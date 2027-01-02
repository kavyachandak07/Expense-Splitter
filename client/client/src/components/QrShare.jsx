import { useToast } from "./Toast";

async function qrToFile(svg, caption, filename) {
  const xml = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise((ok, bad) => {
      img.onload = ok;
      img.onerror = bad;
      img.src = url;
    });
    const W = 720;
    const pad = 48;
    const qr = W - pad * 2;
    const capH = caption ? 120 : 0;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = W + capH;
    const g = canvas.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, pad, pad, qr, qr);
    if (caption) {
      g.fillStyle = "#1f1a4d";
      g.textAlign = "center";
      g.font = "700 34px system-ui, sans-serif";
      g.fillText(caption, W / 2, W + 20, W - 60);
      g.fillStyle = "#6f6a94";
      g.font = "500 24px system-ui, sans-serif";
      g.fillText("Scan with GPay, PhonePe or Paytm", W / 2, W + 64, W - 60);
    }
    const blob = await new Promise((ok) => canvas.toBlob(ok, "image/png"));
    if (!blob) throw new Error("no image");
    return new File([blob], filename, { type: "image/png" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function ShareQrButton({ boxRef, caption = "", filename = "upi-qr.png", label = "Share QR" }) {
  const toast = useToast();

  async function onClick() {
    const svg = boxRef.current?.querySelector("svg");
    if (!svg) return;
    try {
      const file = await qrToFile(svg, caption, filename);
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: caption || "Pay me on UPI", text: caption });
        } catch (e) {
          if (e?.name !== "AbortError") throw e;
        }
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast?.success("QR saved as a picture. You can send it from your downloads.");
    } catch {
      toast?.error("Could not make the QR picture in this browser.");
    }
  }

  return (
    <button type="button" className="btn ghost small" onClick={onClick}>
      {label}
    </button>
  );
}