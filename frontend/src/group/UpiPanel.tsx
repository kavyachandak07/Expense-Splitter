/** One settle-up payment as a UPI link and a QR code. */

import { QRCodeSVG } from "qrcode.react";
import { Link } from "react-router";

import type { User } from "../api/types";
import { formatRupees } from "../money";
import { upiLink } from "../upi";

interface UpiPanelProps {
  receiver: User;
  amountPaise: number;
  groupName: string;
  /** true: I pay. false: I get the money, and show the code to the friend who pays. */
  iAmPaying: boolean;
}

export function UpiPanel({ receiver, amountPaise, groupName, iAmPaying }: UpiPanelProps) {
  if (receiver.upi_id === null) {
    return (
      <p className="text-sm text-slate-600">
        {iAmPaying ? (
          `${receiver.name} hasn't added a UPI ID yet. Ask for it, or pay another way.`
        ) : (
          <>
            <Link to="/account" className="font-medium text-teal-700 hover:underline">
              Add your UPI ID
            </Link>{" "}
            so that friends can pay you with a link or a QR code.
          </>
        )}
      </p>
    );
  }

  const link = upiLink({
    upiId: receiver.upi_id,
    name: receiver.name,
    amountPaise,
    note: `HostelSplit ${groupName}`,
  });
  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
      {iAmPaying && (
        <a
          href={link}
          className="block rounded-lg bg-teal-700 px-4 py-2 text-center text-base font-medium text-white hover:bg-teal-800"
        >
          Open UPI app
        </a>
      )}
      <p>
        {iAmPaying
          ? "On a computer, or if no app opens, scan this code with a UPI app:"
          : "Let your friend scan this code with a UPI app:"}
      </p>
      {/* The white margin around the code (4 squares) is part of the QR standard: scanners need it. */}
      <QRCodeSVG
        value={link}
        title={`UPI QR code: pay ${receiver.name} ${formatRupees(amountPaise)}`}
        size={200}
        marginSize={4}
        className="mx-auto rounded-lg"
      />
      <p className="text-center break-all">
        UPI ID: <strong className="select-all">{receiver.upi_id}</strong>
      </p>
      <p>
        {iAmPaying && `Before you enter your PIN, check that the app shows ${receiver.name}'s name. `}
        HostelSplit can't see UPI payments, so tap <strong>Record payment</strong> once the money has arrived.
      </p>
    </div>
  );
}
