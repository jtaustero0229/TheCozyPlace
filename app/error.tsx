"use client";
export default function Problem({ reset }: { reset: () => void }) {
  return <main className="band sec"><h1>The records could not be loaded</h1><p style={{ margin: "12px 0 20px" }}>Nothing was changed. Check your connection and try again.</p><button className="main" onClick={reset}>Try again</button></main>;
}
