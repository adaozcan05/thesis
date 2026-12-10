import { VoteTally } from "./Voting";

const STEPS = [
  ["Idea", "Someone puts a ticker on the table with a long or short view. Live prices and the company's reported financials load with it."],
  ["Research", "The team collects documents, notes and tasks on the pitch. The AI drafts the memo from that research and then argues against it."],
  ["Vote", "The committee votes Buy, Hold or Pass on sealed ballots. The result, the ballots and the share price are kept on record."],
  ["Portfolio", "Approved pitches become paper positions, measured against putting the same money into the S&P 500 on the same dates."],
];

const FEATURES = [
  ["Market data", "Price history, valuation multiples and the 52-week range for any listed stock, from New York to London and Paris."],
  ["Reported financials", "Four years of revenue, margins and free cash flow from the company's annual SEC filings, aligned to its fiscal year."],
  ["AI memo draft", "Thesis, risks, catalysts and valuation written from your team's research, citing figures rather than inventing them."],
  ["Devil's advocate", "The most sceptical committee member, on demand: the weakest points of the case and the questions to answer before the vote."],
  ["Decision record", "Every call the club has voted on, with the price at the time and how the stock has moved since."],
  ["Benchmarked portfolio", "Position weights, entry and exit dates, and the fund's excess return over the S&P 500, drawn as growth of 100."],
];

function SamplePitch() {
  return (
    <figure className="lp-sample" aria-label="An example pitch, with made-up figures">
      <div className="lp-sample-head">
        <span className="ticker">NWS</span>
        <span className="dir dir-long">Long</span>
        <span className="stage stage-voting">Voting</span>
      </div>
      <p className="lp-sample-company">Northwind Systems</p>
      <p className="lp-sample-thesis">
        The market prices Northwind as a cyclical hardware maker. Services are now 38% of sales and deserve a software multiple.
      </p>
      <table className="table table-financials">
        <thead>
          <tr><th scope="col"><span className="sr-only">Line item</span></th><th scope="col" className="num">FY23</th><th scope="col" className="num">FY24</th><th scope="col" className="num">FY25</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Revenue</th><td className="num">$4.1B</td><td className="num">$4.6B</td><td className="num">$5.3B</td></tr>
          <tr className="is-derived"><th scope="row">Operating margin</th><td className="num">18.2%</td><td className="num">20.5%</td><td className="num">23.1%</td></tr>
          <tr><th scope="row">Free cash flow</th><td className="num">$0.6B</td><td className="num">$0.8B</td><td className="num">$1.1B</td></tr>
        </tbody>
      </table>
      <div className="lp-sample-vote">
        <span className="kicker">Committee vote</span>
        <VoteTally buy={4} hold={1} pass={1} />
      </div>
      <blockquote className="critique-verdict">
        <span className="kicker">Devil&apos;s advocate</span>
        Services growth slowed for two quarters running. The case needs it to re-accelerate, and nothing in the research shows why it would.
      </blockquote>
      <figcaption>Example pitch. The company and figures are made up.</figcaption>
    </figure>
  );
}

export default function LandingPage({ onLogin, onRegister }) {
  return (
    <div className="lp">
      <header className="lp-nav">
        <span className="wordmark">Thesis</span>
        <nav aria-label="Page">
          <a href="#how">How it works</a>
          <a href="#inside">What&apos;s inside</a>
        </nav>
        <div className="button-row">
          <button className="btn btn-quiet" onClick={onLogin}>Log in</button>
          <button className="btn btn-primary" onClick={onRegister}>Create an account</button>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-text">
            <p className="kicker">For student investment clubs</p>
            <h1>Where the club makes its case.</h1>
            <p className="lp-lede">
              Thesis takes a stock idea from first research to a committee vote to a paper portfolio, with live prices,
              SEC filings, and an AI analyst that drafts the memo and then argues against it.
            </p>
            <div className="button-row">
              <button className="btn btn-primary btn-lg" onClick={onRegister}>Set up your fund</button>
              <button className="btn btn-lg" onClick={onLogin}>Log in</button>
            </div>
          </div>
          <SamplePitch />
        </section>

        <section className="lp-section" id="how" aria-labelledby="how-title">
          <h2 className="lp-section-title" id="how-title">How a pitch moves</h2>
          <ol className="steps">
            {STEPS.map(([title, text], i) => (
              <li key={title}>
                <span className="steps-num num">{String(i + 1).padStart(2, "0")}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-section" id="inside" aria-labelledby="inside-title">
          <h2 className="lp-section-title" id="inside-title">What&apos;s inside</h2>
          <dl className="lp-features">
            {FEATURES.map(([title, text]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="lp-close">
          <h2>Bring the next pitch to the committee.</h2>
          <p>Create a fund, invite your analysts, and put the first ticker on the table.</p>
          <button className="btn btn-inverse btn-lg" onClick={onRegister}>Create an account</button>
        </section>
      </main>

      <footer className="lp-foot">
        <span className="wordmark">Thesis</span>
        <span>A research workspace for student investment clubs. Market data from Yahoo Finance; filings from SEC EDGAR.</span>
      </footer>
    </div>
  );
}
