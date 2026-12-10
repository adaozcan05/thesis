import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { formatPrice, formatDate } from "../format";
import { VOTE_CHOICES } from "../pitch";
import Icon from "./Icon";

const CHOICE_LABEL = Object.fromEntries(VOTE_CHOICES.map((c) => [c.id, c.label]));

/** The Buy / Hold / Pass split as one stacked bar, with the counts written out beside it. */
export function VoteTally({ buy, hold, pass, compact = false }) {
  const parts = [["buy", buy], ["hold", hold], ["pass", pass]];
  const total = buy + hold + pass;
  const summary = parts.map(([id, n]) => `${n} ${CHOICE_LABEL[id]}`).join(", ");
  return (
    <div className={`tally ${compact ? "tally-compact" : ""}`}>
      <div className="tally-bar" role="img" aria-label={`Votes: ${summary}`}>
        {total > 0 && parts.filter(([, n]) => n > 0).map(([id, n]) => (
          <span key={id} className={`tally-seg vote-${id}`} style={{ flexGrow: n }} title={`${CHOICE_LABEL[id]}: ${n} of ${total}`} />
        ))}
      </div>
      <div className="tally-legend num" aria-hidden="true">
        {parts.map(([id, n]) => <span key={id}><i className={`tally-key vote-${id}`} />{n} {CHOICE_LABEL[id]}</span>)}
      </div>
    </div>
  );
}

export function OutcomeBadge({ outcome }) {
  const approved = outcome === "approved";
  return <span className={`outcome ${approved ? "outcome-approved" : "outcome-rejected"}`}>{approved ? "Approved" : "Rejected"}</span>;
}

export function DecisionCard({ decision: d }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="decision">
      <header className="decision-head">
        <OutcomeBadge outcome={d.outcome} />
        <span className="muted">
          {formatDate(d.created_at)}
          {d.price != null && <> · at {formatPrice(d.price, d.currency)}</>}
          {d.decided_by_name && <> · closed by {d.decided_by_name}</>}
        </span>
      </header>
      <VoteTally buy={d.buy_count} hold={d.hold_count} pass={d.pass_count} />
      {d.note && <p className="decision-note">{d.note}</p>}
      {d.ballots?.length > 0 && (
        <>
          <button className="link" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? "Hide ballots" : `Show ${d.ballots.length} ballots`}
          </button>
          {open && (
            <ul className="ballots">
              {d.ballots.map((b, i) => (
                <li key={i}>
                  <span className="ballot-choice"><i className={`tally-key vote-${b.choice}`} />{CHOICE_LABEL[b.choice]}</span>
                  <span>{b.name}</span>
                  {b.comment && <q className="muted">{b.comment}</q>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  );
}

/** The live ballot on a pitch while it is in the voting stage. */
export function VotingPanel({ pitchId, onClosed }) {
  const [status, setStatus] = useState(null);
  const [choice, setChoice] = useState(null);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [closing, setClosing] = useState(false);
  const [closeNote, setCloseNote] = useState("");

  const load = useCallback(async () => {
    const s = await api.getVoteStatus(pitchId);
    setStatus(s);
    setChoice(s.my_vote?.choice || null);
    setComment(s.my_vote?.comment || "");
  }, [pitchId]);

  useEffect(() => { load().catch((err) => setError(err.message)); }, [load]);

  const act = async (action) => {
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!status) return <section className="section vote"><p className="loading">{error || "Loading the vote…"}</p></section>;

  const mine = status.my_vote;
  const changed = choice !== (mine?.choice || null) || comment !== (mine?.comment || "");

  return (
    <section className="section vote" aria-labelledby="vote-title">
      <div className="section-head">
        <h2 className="section-title" id="vote-title">Committee vote</h2>
        <span className="vote-count num">{status.voters.length} of {status.eligible_count} voted</span>
      </div>
      <p className="section-note">Ballots stay sealed until the vote closes. The pitch is approved if more than half of the votes are Buy.</p>

      {status.can_vote && (
        <div className="ballot">
          <div className="segmented segmented-vote" role="radiogroup" aria-label="Your vote">
            {VOTE_CHOICES.map((c) => (
              <button key={c.id} role="radio" aria-checked={choice === c.id} className={`vote-${c.id}`} onClick={() => setChoice(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={500}
            placeholder="Why? One line helps the post-mortem (optional)" aria-label="Comment" />
          <div className="button-row">
            {mine && <span className="muted">You voted {CHOICE_LABEL[mine.choice]}</span>}
            {mine && <button className="btn btn-sm" disabled={saving} onClick={() => act(async () => { await api.withdrawVote(pitchId); await load(); })}>Withdraw</button>}
            <button className="btn btn-sm btn-primary" disabled={!choice || !changed || saving}
              onClick={() => act(async () => { await api.castVote(pitchId, choice, comment.trim()); await load(); })}>
              {mine ? "Update vote" : "Cast vote"}
            </button>
          </div>
        </div>
      )}

      {status.voters.length > 0 && (
        <p className="voters"><span className="muted">Voted:</span> {status.voters.map((v) => v.name).join(", ")}</p>
      )}

      {status.can_close && (
        <div className="vote-close">
          {closing ? (
            <>
              <textarea value={closeNote} onChange={(e) => setCloseNote(e.target.value)} rows={2} maxLength={2000}
                placeholder="Committee note for the record, e.g. position size or what to revisit (optional)" aria-label="Committee note" />
              <div className="button-row">
                <button className="btn btn-sm" onClick={() => setClosing(false)}>Cancel</button>
                <button className="btn btn-sm btn-primary" disabled={saving}
                  onClick={() => act(async () => onClosed(await api.closeVote(pitchId, closeNote.trim())))}>
                  Close vote and reveal result
                </button>
              </div>
            </>
          ) : (
            <button className="btn btn-sm" onClick={() => setClosing(true)}><Icon name="gavel" /> Close the vote</button>
          )}
        </div>
      )}

      {error && <p className="form-error">{error}</p>}
    </section>
  );
}
