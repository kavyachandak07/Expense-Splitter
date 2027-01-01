import { useState } from "react";

const MAX_MB = 5;

// A button that opens the file picker and passes the chosen picture to onPick.
export default function PickImage({ children, onPick, className = "btn small" }) {
  const [error, setError] = useState("");
  return (
    <>
      <label className={`${className} pick`}>
        {children}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files[0];
            e.target.value = ""; // lets the same file be picked again
            if (!file) return;
            const tooBig = file.size > MAX_MB * 1024 * 1024;
            setError(tooBig ? `The picture must be smaller than ${MAX_MB} MB` : "");
            if (!tooBig) onPick(file);
          }}
        />
      </label>
      {error && <p className="msg error">{error}</p>}
    </>
  );
}
