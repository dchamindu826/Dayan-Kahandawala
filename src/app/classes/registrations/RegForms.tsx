"use client";

import { useActionState, useState, useTransition } from "react";
import Sheet from "@/components/Sheet";
import { importRegistrations, makeFormKey, type RegResult } from "./actions";

type Opt = { id: string; name: string };

/** Upload an Excel (.xlsx) or CSV file of registrations into the inbox. */
export function ImportSheet({ branches }: { branches: Opt[] }) {
  return (
    <Sheet trigger="Upload Excel / CSV" title="Upload registrations" className="btn ghost">
      {(close) => <ImportForm branches={branches} close={close} />}
    </Sheet>
  );
}
function ImportForm({ branches, close }: { branches: Opt[]; close: () => void }) {
  const [state, action, pending] = useActionState<RegResult, FormData>(importRegistrations, undefined);
  return (
    <form action={action}>
      <p className="meta" style={{ marginTop: 0 }}>
        Use the Google Form responses sheet (File → Download → Microsoft Excel or CSV) or any sheet with the same column names. The first row must be the column names. Rows already in the inbox are skipped, so the same file can be uploaded again.
      </p>
      <div className="form-grid">
        <label className="field full"><span>Excel or CSV file</span><input className="input" type="file" name="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" required /></label>
        {branches.length > 1 && (
          <label className="field full"><span>Branch for all rows (optional)</span>
            <select className="input" name="branchId" defaultValue="">
              <option value="">Pick later, row by row</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      {state?.ok && <div className="alert ok" style={{ marginTop: 12 }}>{state.message}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>{state?.ok ? "Done" : "Cancel"}</button>
        <button className="btn" disabled={pending}>{pending ? "Reading…" : "Upload to inbox"}</button>
      </div>
    </form>
  );
}

const script = (endpoint: string, key: string) => `// Dayan Kahandawala: sends Google Form answers to the class dashboard inbox.
const ENDPOINT = "${endpoint}";
const KEY = "${key}";

// Runs by itself on every new form answer (set up the trigger once, see the steps)
function onFormSubmit(e) {
  const sheet = e.range.getSheet();
  const cols = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, cols).getDisplayValues()[0];
  const values = sheet.getRange(e.range.getRow(), 1, 1, cols).getDisplayValues()[0];
  send_({ headers: headers, values: values });
}

// Run this once by hand to send all the answers that came in before
function sendAllPastAnswers() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheets().find(function (s) { return /form|response/i.test(s.getName()); }) || ss.getSheets()[0];
  const data = sheet.getDataRange().getDisplayValues();
  for (let i = 1; i < data.length; i += 200) send_({ headers: data[0], rows: data.slice(i, i + 200) });
}

function send_(body) {
  const res = UrlFetchApp.fetch(ENDPOINT, {
    method: "post",
    contentType: "application/json",
    headers: { "X-Form-Key": KEY },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error("Class dashboard said " + res.getResponseCode() + ": " + res.getContentText());
}
`;

/** Connect the Google Form: make a link key and get the Apps Script to paste into the responses sheet. */
export function FormLinkSheet({ connectedAt, endpoint }: { connectedAt: string | null; endpoint: string }) {
  return (
    <Sheet trigger={connectedAt ? "Google Form: connected" : "Connect Google Form"} title="Connect the Google Form" className={connectedAt ? "btn ghost" : "btn"}>
      {(close) => <FormLink connectedAt={connectedAt} endpoint={endpoint} close={close} />}
    </Sheet>
  );
}
function FormLink({ connectedAt, endpoint, close }: { connectedAt: string | null; endpoint: string; close: () => void }) {
  const [key, setKey] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const code = key ? script(endpoint, key) : "";
  return (
    <div className="form-link">
      <p className="meta" style={{ marginTop: 0 }}>
        {connectedAt
          ? `A link key was made on ${new Date(connectedAt).toLocaleDateString("en-GB", { dateStyle: "medium" })}. Making a new one stops the old script until you paste the new one.`
          : "Each new answer on the form will arrive in this inbox by itself. It takes about five minutes to set up, once."}
      </p>
      {!key ? (
        <>
          {err && <div className="alert">{err}</div>}
          <div className="form-foot">
            <button type="button" className="btn ghost" onClick={close}>Close</button>
            <button
              type="button"
              className="btn"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await makeFormKey();
                  if (r?.token) setKey(r.token);
                  else setErr(r?.error ?? "Could not make a key");
                })
              }
            >
              {pending ? "Making…" : connectedAt ? "Make a new link key" : "Make link key and script"}
            </button>
          </div>
        </>
      ) : (
        <>
          <ol className="steps-list">
            <li>Open the form&apos;s <b>responses Google Sheet</b> (in the form: Responses → View in Sheets).</li>
            <li>In the sheet: <b>Extensions → Apps Script</b>. Delete what is there, paste the script below, press <b>Save</b>.</li>
            <li>On the left click <b>Triggers</b> (the clock) → <b>Add Trigger</b>. Function: <code>onFormSubmit</code>, event source: <b>From spreadsheet</b>, event type: <b>On form submit</b>. Save and allow access with the Google account.</li>
            <li>To bring in the answers that came before: pick <code>sendAllPastAnswers</code> at the top and press <b>Run</b> once.</li>
          </ol>
          <div className="alert warn" style={{ margin: "12px 0" }}>The key is shown only now. Keep it private: anyone with it can add rows to the inbox.</div>
          <textarea className="input code-box" readOnly value={code} rows={12} onFocus={(e) => e.currentTarget.select()} aria-label="Apps Script" />
          <div className="form-foot">
            <button type="button" className="btn ghost" onClick={close}>Done</button>
            <button type="button" className="btn" onClick={() => navigator.clipboard?.writeText(code).then(() => setCopied(true))}>{copied ? "Copied" : "Copy script"}</button>
          </div>
        </>
      )}
    </div>
  );
}
