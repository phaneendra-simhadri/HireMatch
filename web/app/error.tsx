'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="problem">
      <h1>The matching service did not answer</h1>
      <p>It may still be starting. The first start downloads the language model, which can take a minute.</p>
      <button className="primary" onClick={reset}>Try again</button>
    </main>
  );
}
