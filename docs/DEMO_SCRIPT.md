# Demo script: 2 minutes

What to click and what to say, for the video and for showing the app live. Every amount below comes from the same demo
data, so it is the same each time. `backend/tests/test_demo_script.py` repeats the steps through the API and fails if an
amount in the app and an amount here stop being equal.

## Once, the day before (about 10 minutes)

The demo needs a group on the live app with four **made-up** people, so that no friend's name or email is in the video.

1. Sign up four times: **Aman**, **Riya**, **Karan** and **Neha**, with emails such as `aman@example.com` (that ending
   belongs to nobody) and a password that only you know. If an email is taken, use another one.
2. As **Aman**, tap your name and save the UPI ID `aman.demo@example`. No bank has this ending, so nobody can pay it.
3. As **Neha**, create the group **Rishikesh trip** and add the other three.
4. As **Karan**, add three expenses. Choose who paid under *Paid by*:

   | What | Amount | Paid by | Split |
   |---|---|---|---|
   | Bus tickets | 1240 | Neha | equally, all four |
   | Rafting | 4000 | Aman | equally, all four |
   | Cafe lunch | 1330 | Riya | percentages: Aman 30, Riya 20, Karan 25, Neha 25 |

5. Still as Karan: **Record another payment**, from Karan to Aman, ₹500. The page now says **You owe ₹1,142.50**. If not,
   compare the four entries with this list.
6. Save [the sample bill](images/sample-bill.png) on the device you will use, and scan it once. It was drawn for this
   demo. Gemini read it correctly twice on 29 December, but check every amount. A real paper bill is even better to show, but then the
   amounts below are different.

**After each rehearsal**, go back to the start: **Undo** the payment of ₹411.00 and delete the dinner.

## Five minutes before

1. **Open https://hostel-split-one.vercel.app 5 minutes early.** The free server sleeps when nobody uses it and needs about a
   minute to wake up.
2. Log in as Karan, and stay on *Your groups*.
3. Open the README on GitHub in a second tab.
4. In a narrow window, or on a phone, the page looks best. Turn off notifications: they would be in the video.

## The script

The words are a suggestion. Say them in your own way, and leave out anything you couldn't explain if asked.

| Time | Click | Say |
|---|---|---|
| 0:00 | Nothing yet. *Your groups* is open. | "In a hostel somebody always pays for everybody: food, trips, the room heater. After a month nobody knows who owes whom. HostelSplit keeps track." |
| 0:12 | Open **Rishikesh trip**. Open **Who owes whom**. | "I am Karan, and I owe ₹1,142.50. Between the four of us there are 6 debts. The Settle-Up plan clears all of them with 3 payments." |
| 0:30 | Scroll down to *Expenses* → **Scan a bill** → choose the sample bill. | "Now a dinner. I take a photo of the bill, and Google's Gemini reads the items, the tax and the total. That takes a few seconds." (On 29 Dec it took 11 and 23 seconds. If you have to wait, cut it from the video.) |
| 0:45 | At *Chicken curry*, untick **Neha**. Point at the shares at the bottom. | "I check what was read. Neha had no chicken, so she pays ₹178.50 and everybody else ₹276.50. The tax is shared in proportion. Together that is exactly ₹1,008.00." |
| 1:02 | **Save**. Scroll up to *Balances*. | "I paid the dinner, so I owe less now: ₹411.00. The plan was worked out again." |
| 1:12 | **Pay by UPI** next to *You pay Aman*. | "This code opens a UPI app with the name and the amount filled in. HostelSplit itself never touches the money." |
| 1:24 | **Record payment** → **Save payment**. | "Once I have paid, I write it down, and I am settled up." |
| 1:34 | Second tab: the README, at *Architecture*. | "React in front, FastAPI and PostgreSQL behind it. Money is stored in whole paise, never as decimals, so the balances always add up to zero. Redis and Gemini are optional: without them the app still works." |
| 1:50 | Scroll to *AI use*. | "I chose this project and directed the work. Claude, an AI assistant, wrote most of the code, and the README says so. Thank you." |

## If something goes wrong

- **The server is still asleep.** The page says so and waits. Keep talking about the problem, or cut this from the video.
- **Gemini is busy, or the scan takes too long.** The app tries three times, which can take a minute. Cancel, and use **Add
  expense** instead: *Demo Canteen*, 1008, exact amounts 276.50 for Aman, Riya and Karan and 178.50 for Neha. Everything
  after that is the same. Say what happened: "The free bill reader is busy, so I type it in."
- **No internet.** On your own computer, `python -m app.seed` makes the same group with the same amounts (see *Run the
  backend locally* in the README). Log in as `karan@example.com` with `hostel-demo`. The scan needs a key there.

## Three traps

- **Don't pay the QR code.** The UPI ID is made up, and the payment would fail. You only show the code.
- **Don't say "the fewest possible payments".** The plan needs at most one payment fewer than there are people. In rare cases
  an even shorter plan exists. (Day 8)
- **Don't say that the app knows when somebody has paid.** It doesn't: a person records the payment. (Day 15)

## Questions you may get

Short answers are here, the reasons are in the section of [WALKTHROUGH.md](WALKTHROUGH.md) in brackets.

1. **How does the Settle-Up plan work?** Everybody's debts are added up to one balance each. Then whoever owes the most pays
   whoever gets the most, until everyone is at zero. (Day 8)
2. **Why paise and not rupees with decimals?** Computers can't store most decimals exactly: 0.1 + 0.2 isn't 0.3. Whole numbers
   always add up. (Days 1 and 4)
3. **₹100 between three people: who pays the extra paisa?** One of them pays ₹33.34, always chosen by the same rule. The total is
   never off. (Day 4)
4. **What if Gemini reads a price wrong?** Nothing is saved before a person has checked it, and the page warns if the items don't
   add up to the printed total. (Day 16)
5. **What if two people change something at the same moment?** Changes to one group take turns, because the database locks the
   group. (27 December, "Leaving and deleting a group")
6. **What is new here, compared with Splitwise?** Splitting expenses and simplifying debts are not new. Here a bill photo, a
   split item by item with the tax in proportion, and a UPI code with the amount filled in are in one free app. (Days 15 and 16)
7. **Who tested it?** 4–5 friends used the live app on 27 December. They liked it and reported no problems. That was one try, not
   weeks of daily use.
8. **What did the AI do, and what did you do?** Answer this one truthfully and in your own words. The section *AI use* in the
   README is the starting point.
