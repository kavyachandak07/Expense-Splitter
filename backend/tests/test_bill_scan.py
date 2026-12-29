"""Bill scan with a pretend Gemini: no test ever talks to Google or needs a key."""

import base64
import json

import httpx
import pytest

from app import bill_scan
from app.bill_scan import BillReader, get_bill_reader, image_type, to_paise
from app.config import Settings
from app.main import app
from app.rate_limit import SCAN_PER_USER
from app.routers.bill_scan import MAX_PHOTO_BYTES

JPEG = b"\xff\xd8\xff" + b"pretend photo"

CANTEEN_BILL = {
    "description": "Ravindra Canteen",
    "items": [
        {"name": "Masala dosa x2", "price": "120.00"},
        {"name": "Cold coffee", "price": "45.50"},
    ],
    "charges": [{"name": "GST", "amount": "8.28"}, {"name": "Discount", "amount": "-10.00"}],
    "total": "163.78",
}


def gemini_says(answer):
    """The envelope that Gemini puts around its answer."""
    text = answer if isinstance(answer, str) else json.dumps(answer)
    return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})


@pytest.fixture()
def gemini(monkeypatch):
    """Set gemini.reply to choose what comes back. gemini.requests holds what was sent.

    gemini.first holds replies that come before it, one for each try.
    """
    monkeypatch.setattr(bill_scan, "PAUSES", (0, 0))  # no waiting in tests

    class PretendGemini:
        reply = gemini_says(CANTEEN_BILL)
        first: list[httpx.Response | Exception] = []
        requests: list[httpx.Request] = []

        def handle(self, request):
            self.requests.append(request)
            reply = self.first.pop(0) if self.first else self.reply
            if isinstance(reply, Exception):
                raise reply
            return reply

    pretend = PretendGemini()
    pretend.requests = []
    pretend.first = []
    http = httpx.Client(transport=httpx.MockTransport(pretend.handle))
    app.dependency_overrides[get_bill_reader] = lambda: BillReader(
        "secret-key", "some-model", "backup-model", http
    )
    yield pretend
    app.dependency_overrides.pop(get_bill_reader, None)


@pytest.fixture()
def no_key():
    app.dependency_overrides[get_bill_reader] = lambda: None
    yield
    app.dependency_overrides.pop(get_bill_reader, None)


def scan(client, headers, photo=JPEG):
    return client.post("/groups/1/bill-scan", files={"photo": photo}, headers=headers)


# --- What comes out -------------------------------------------------------------------------------


def test_a_bill_becomes_items_charges_and_total_in_paise(client, people, gemini):
    response = scan(client, people["Riya"])
    assert response.status_code == 200
    assert response.json() == {
        "description": "Ravindra Canteen",
        "items": [
            {"name": "Masala dosa x2", "price_paise": 12000},
            {"name": "Cold coffee", "price_paise": 4550},
        ],
        "charges_paise": 828 - 1000,
        "total_paise": 16378,
    }


def test_scanning_saves_nothing(client, people, gemini):
    scan(client, people["Riya"])
    assert client.get("/groups/1/expenses", headers=people["Riya"]).json() == []


def test_unreadable_amounts_are_left_for_a_person(client, people, gemini):
    items = [{"name": "Tea", "price": ""}, {"name": "", "price": "-5"}]
    gemini.reply = gemini_says(CANTEEN_BILL | {"items": items, "total": "?"})
    body = scan(client, people["Riya"]).json()
    assert body["items"] == [
        {"name": "Tea", "price_paise": None},
        {"name": "Item", "price_paise": None},
    ]
    assert body["total_paise"] is None


def test_names_are_made_safe_to_store(client, people, gemini):
    items = [{"name": "Tea\x00\n  special " + "x" * 200, "price": "10"}]
    gemini.reply = gemini_says(CANTEEN_BILL | {"items": items})
    name = scan(client, people["Riya"]).json()["items"][0]["name"]
    assert name.startswith("Tea special xxx")
    assert len(name) == 100


def test_the_models_thoughts_are_not_part_of_its_answer(client, people, gemini):
    parts = [{"text": "Let me see...", "thought": True}, {"text": json.dumps(CANTEEN_BILL)}]
    gemini.reply = httpx.Response(200, json={"candidates": [{"content": {"parts": parts}}]})
    assert scan(client, people["Riya"]).status_code == 200


@pytest.mark.parametrize(
    ("text", "paise"),
    [
        ("120", 12000),
        ("120.5", 12050),
        ("1.15", 115),  # 1.15 * 100 is 114.99999999999999 with floats
        ("1,25,000.00", 12500000),
        ("₹ 80", 8000),
        ("Rs. 80.00", 8000),
        ("80/-", 8000),
        ("-10.00", -1000),
        ("-₹10", -1000),
        ("", None),
        ("abc", None),
        ("12.345", None),
        ("1e5", None),
        ("99999999999", None),  # above the limit of ₹1 crore
        ("9" * 5000, None),
    ],
)
def test_to_paise(text, paise):
    assert to_paise(text) == paise


# --- What is sent to Google -----------------------------------------------------------------------


def test_request_to_gemini(client, people, gemini):
    scan(client, people["Riya"])
    (request,) = gemini.requests
    assert str(request.url).endswith("/v1beta/models/some-model:generateContent")
    assert request.headers["x-goog-api-key"] == "secret-key"
    image, prompt = json.loads(request.content)["contents"][0]["parts"]
    assert image["inlineData"]["mimeType"] == "image/jpeg"
    assert base64.b64decode(image["inlineData"]["data"]) == JPEG
    assert "Riya" not in prompt["text"]  # nothing about the group or its people


# --- Who may scan, and what ----------------------------------------------------------------------


def test_only_members_can_scan(client, people, gemini):
    assert scan(client, {}).status_code == 401
    assert scan(client, people["Dev"]).status_code == 404
    assert gemini.requests == []


def test_a_file_that_is_no_photo_is_not_sent_on(client, people, gemini):
    assert scan(client, people["Riya"], b"%PDF-1.7").status_code == 415
    assert scan(client, people["Riya"], b"").status_code == 415
    assert gemini.requests == []


def test_a_huge_photo_is_not_sent_on(client, people, gemini):
    assert scan(client, people["Riya"], JPEG + b"x" * MAX_PHOTO_BYTES).status_code == 413
    assert gemini.requests == []


def test_one_person_cannot_use_up_the_quota_for_everybody(client, people, gemini):
    for _ in range(SCAN_PER_USER.tries):
        assert scan(client, people["Riya"]).status_code == 200
    assert scan(client, people["Riya"]).status_code == 429
    assert len(gemini.requests) == SCAN_PER_USER.tries
    assert scan(client, people["Aman"]).status_code == 200


def test_image_types():
    assert image_type(b"\x89PNG\r\n\x1a\n....") == "image/png"
    assert image_type(b"RIFF\x00\x00\x00\x00WEBPVP8 ") == "image/webp"
    assert image_type(b"RIFF\x00\x00\x00\x00WAVEfmt ") is None  # a sound file starts the same way


# --- When it goes wrong ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("reply", "status", "words"),
    [
        (httpx.ConnectTimeout("slow"), 502, "did not answer"),
        (httpx.Response(429, json={}), 429, "Try again later"),
        (httpx.Response(400, json={"error": "bad key"}), 502, "not working"),
        (httpx.Response(503, json={"error": "high demand"}), 502, "busy"),
        (httpx.Response(200, text="not json"), 502, "could not be read"),
        (httpx.Response(200, json={"promptFeedback": {}}), 502, "could not be read"),
        (gemini_says("Sure! Here is your bill:"), 502, "could not be read"),
        (gemini_says({"items": "none"}), 502, "could not be read"),
        (gemini_says(CANTEEN_BILL | {"items": []}), 422, "No bill"),
    ],
)
def test_every_failure_gets_a_readable_message(client, people, gemini, reply, status, words):
    gemini.reply = reply
    response = scan(client, people["Riya"])
    assert response.status_code == status
    assert words in response.json()["detail"]
    assert "secret-key" not in response.text


def models_asked(gemini):
    return [request.url.path.split("/")[-1].split(":")[0] for request in gemini.requests]


@pytest.mark.parametrize("trouble", [httpx.Response(503), httpx.ReadTimeout("silence")])
def test_the_backup_model_is_asked_when_the_first_one_is_busy(client, people, gemini, trouble):
    gemini.first = [trouble]
    assert scan(client, people["Riya"]).status_code == 200
    assert models_asked(gemini) == ["some-model", "backup-model"]


def test_the_first_try_gives_up_early(client, people, gemini):
    """A silent model once cost 20 seconds, while the backup would have answered in 2."""
    gemini.reply = httpx.Response(503)
    scan(client, people["Riya"])
    limits = [request.extensions["timeout"]["read"] for request in gemini.requests]
    assert limits == [8, 20, 20]


def test_the_first_model_gets_a_second_chance(client, people, gemini):
    gemini.first = [httpx.Response(503), httpx.ReadTimeout("silence")]
    assert scan(client, people["Riya"]).status_code == 200
    assert models_asked(gemini) == ["some-model", "backup-model", "some-model"]


def test_it_gives_up_after_three_busy_answers(client, people, gemini):
    gemini.reply = httpx.Response(503)
    assert scan(client, people["Riya"]).status_code == 502
    assert len(gemini.requests) == 3


@pytest.mark.parametrize("reply", [httpx.Response(400), httpx.Response(429)])
def test_a_wrong_key_or_a_used_up_quota_is_not_asked_again(client, people, gemini, reply):
    gemini.reply = reply
    scan(client, people["Riya"])
    assert len(gemini.requests) == 1


# --- With and without a key ----------------------------------------------------------------------


def test_features_say_whether_there_is_a_key(client, gemini):
    assert client.get("/features").json() == {"bill_scan": True}


def test_without_a_key_the_feature_is_off(client, people, no_key):
    assert client.get("/features").json() == {"bill_scan": False}
    assert scan(client, people["Riya"]).status_code == 503


def test_settings_keep_the_key_secret():
    settings = Settings(gemini_api_key=" abc123\n")
    assert settings.gemini_api_key.get_secret_value() == "abc123"
    assert "abc123" not in repr(settings)
    assert Settings(gemini_api_key="").gemini_api_key is None
