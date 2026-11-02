import { useEffect, useState } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import { formatPrice, formatPct, formatDate } from "../format";
import Icon from "./Icon";
import { Change } from "./MarketPanel";
import { DirectionBadge } from "./PitchList";
import { VoteTally, OutcomeBadge } from "./Voting";

/** Price move since the decision, flipped for shorts so positive always means "the call made money". */
function callReturn(decision, quote) {
  if (decision.price == null || !quote || quote.currency !== decision.currency) return null;
  const move = (quote.price / decision.price - 1) * 100;
  return decision.direction === "short" ? -move : move;
}

function StatTile({ label, value, hint }) {
  return (
    <div className="dv-tile">
      <span className="dv-tile-label">{label}</span>
      <span className="dv-tile-value">{value}</span>
      {hint && <span className="dv-tile-hint">{hint}</span>}
    </div>
  );
}

export default function DecisionsView({ projectId, projectName }) {
  const openThread = useProjectStore((s) => s.openThread);
  const [decisions, setDecisions] = useState(null);
  const [quotes, setQuotes] = useState({});

  useEffect(() => {
    let cancelled = false;
    api.listFundDecisions(projectId).then((rows) => {
      if (cancelled) return;
      setDecisions(rows);
      const tickers = [...new Set(rows.map((d) => d.ticker).filter(Boolean))];
      if (tickers.length) api.getQuotes(tickers).then((q) => { if (!cancelled) setQuotes(q); }).catch(() => {});
    }).catch(() => { if (!cancelled) setDecisions([]); });
    return () => { cancelled = true; };
  }, [projectId]);

  if (decisions === null) return <div className="pt"><div className="pt-loading">Loading decisions…</div></div>;

  const approved = decisions.filter((d) => d.outcome === "approved");
  const approvedReturns = approved.map((d) => callReturn(d, quotes[d.ticker])).filter((r) => r != null);
  const avgReturn = approvedReturns.length
    ? approvedReturns.reduce((a, b) => a + b, 0) / approvedReturns.length
    : null;
  const hits = approvedReturns.filter((r) => r > 0).length;

  return (
    <div className="pt">
      <div className="pt-header">
        <div>
          <h1 className="pt-title">Decisions</h1>
          <p className="pt-subtitle">
            Every call {projectName} has voted on, and how each stock has moved since.
          </p>
        </div>
      </div>

      {decisions.length === 0 ? (
        <div className="pt-empty">
          <Icon name="gavel" className="pt-empty-icon" />
          <p className="pt-empty-title">No decisions yet</p>
          <p className="pt-empty-text">
            Move a pitch to Voting, let the team vote, then close the vote. The result, the ballots
            and the share price at that moment are recorded here.
          </p>
        </div>
      ) : (
        <>
          <div className="dv-tiles">
            <StatTile label="Decisions" value={decisions.length} />
            <StatTile label="Approved" value={`${approved.length} of ${decisions.length}`} />
            <StatTile
              label="Avg return on approved calls"
              value={avgReturn == null ? "—" : formatPct(avgReturn, { signed: true, digits: 1 })}
              hint={approvedReturns.length ? `${hits} of ${approvedReturns.length} in profit · since each vote` : "Needs live prices"}
            />
          </div>

          <ol className="dv-list">
            {decisions.map((d) => {
              const q = quotes[d.ticker];
              const ret = callReturn(d, q);
              return (
                <li key={d.id} className="dv-row">
                  <button className="dv-pitch" onClick={() => openThread(d.thread_id)}>
                    <span className="pt-ticker">{d.ticker || "—"}</span>
                    <span className="dv-title">{d.pitch_title}</span>
                  </button>
                  <div className="dv-badges">
                    <OutcomeBadge outcome={d.outcome} />
                    {d.direction && <DirectionBadge direction={d.direction} />}
                  </div>
                  <div className="dv-tally"><VoteTally compact buy={d.buy_count} hold={d.hold_count} pass={d.pass_count} /></div>
                  <dl className="dv-prices">
                    <div>
                      <dt>{formatDate(d.created_at)}</dt>
                      <dd>{d.price != null ? formatPrice(d.price, d.currency) : "—"}</dd>
                    </div>
                    <div>
                      <dt>Now</dt>
                      <dd>{q ? formatPrice(q.price, q.currency) : "—"}</dd>
                    </div>
                    <div>
                      <dt title="Price move since the vote; for shorts a fall counts as a gain">
                        {d.outcome === "approved" ? "Call return" : "If we had"}
                      </dt>
                      <dd>{ret != null ? <Change pct={ret} /> : "—"}</dd>
                    </div>
                  </dl>
                </li>
              );
            })}
          </ol>
          <p className="dv-foot">
            Returns are price moves since each vote, flipped for shorts, excluding dividends and costs. This is a track record of
            calls; for position sizes and performance against the S&amp;P 500, see Portfolio.
          </p>
        </>
      )}
    </div>
  );
}
