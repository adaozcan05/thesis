import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { formatPrice, formatDate } from "../format";
import { VOTE_CHOICES } from "../pitch";
import Icon from "./Icon";

const CHOICE_LABEL = Object.fromEntries(VOTE_CHOICES.map((c) => [c.id, c.label]));

/** Buy / Hold / Pass split as one stacked bar, with the counts written out beside it. */
export function VoteTally({ buy, hold, pass, compact = false }) {
  const total = buy + hold + pass;
  const parts = [
    { id: "buy", n: buy },
    { id: "hold", n: hold },
    { id: "pass", n: pass },
  ];
  const summary = parts.map((p) => `${p.n} ${CHOICE_LABEL[p.id]}`).join(" · ");
  return (
    <div className={`vt ${compact ? "vt-compact" : ""}`}>
      <div className="vt-bar" role="img" aria-label={`Votes: ${summary}`}>
        {total > 0 && parts.filter((p) => p.n > 0).map((p) => (
          <span key={p.id} className={`vt-seg vt-${p.id}`} style={{ flexGrow: p.n }}
            title={`${CHOICE_LABEL[p.id]}: ${p.n} of ${total}`} />
        ))}
      </div>
      <div className="vt-legend" aria-hidden="true">
        {parts.map((p) => (
          <span key={p.id}><i className={`vt-key vt-${p.id}`} />{p.n} {CHOICE_LABEL[p.id]}</span>
        ))}
      </div>
    </div>
  );
}

export function OutcomeBadge({ outcome }) {
  const ok = outcome === "approved";
  return (
    <span className={`vt-outcome ${ok ? "vt-outcome-ok" : "vt-outcome-no"}`}>
      <Icon name={ok ? "check_circle" : "cancel"} />
      {ok ? "Approved" : "Rejected"}
    </span>
  );
}

export function DecisionCard({ decision }) {
  const [open, setOpen] = useState(false);
  const d = decision;
  return (
    <article className="dc">
      <header className="dc-head">
        <OutcomeBadge outcome={d.outcome} />
        <span className="dc-meta">
          {formatDate(d.created_at)}
          {d.price != null && <> · at {formatPrice(d.price, d.currency)}</>}
          {d.decided_by_name && <> · closed by {d.decided_by_name}</>}
        </span>
      </header>
      <VoteTally buy={d.buy_count} hold={d.hold_count} pass={d.pass_count} />
      {d.note && <p className="dc-note">{d.note}</p>}
      {d.ballots?.length > 0 && (
        <>
          <button className="dc-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <Icon name={open ? "expand_less" : "expand_more"} />
            {open ? "Hide ballots" : `Show ${d.ballots.length} ballots`}
          </button>
          {open && (
            <ul className="dc-ballots">
              {d.ballots.map((b, i) => (
                <li key={i}>
                  <span className={`dc-choice vt-text-${b.choice}`}><i className={`vt-key vt-${b.choice}`} />{CHOICE_LABEL[b.choice]}</span>
                  <span className="dc-voter">{b.name}</span>
                  {b.comment && <span className="dc-comment">“{b.comment}”</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  );
}

/** The live ballot shown on a pitch while it's in the voting stage. */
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

  if (!status) return <section className="vp"><p className="vp-sub">Loading vote…</p></section>;

  const mine = status.my_vote;
  const changed = choice !== (mine?.choice || null) || comment !== (mine?.comment || "");

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.castVote(pitchId, choice, comment.trim());
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const withdraw = async () => {
    setSaving(true);
    try {
      await api.withdrawVote(pitchId);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const close = async () => {
    setSaving(true);
    setError(null);
    try {
      const decision = await api.closeVote(pitchId, closeNote.trim());
      onClosed(decision);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <section className="vp" aria-labelledby="vp-title">
      <div className="vp-head">
        <div>
          <h2 id="vp-title">Committee vote</h2>
          <p className="vp-sub">
            {status.voters.length} of {status.eligible_count} members have voted. Votes stay hidden until the vote closes;
            the pitch passes if more than half are Buy.
          </p>
        </div>
      </div>

      {status.can_vote && (
        <div className="vp-ballot">
          <div className="vp-choices" role="radiogroup" aria-label="Your vote">
            {VOTE_CHOICES.map((c) => (
              <button key={c.id} role="radio" aria-checked={choice === c.id}
                className={`vp-choice vp-choice-${c.id} ${choice === c.id ? "active" : ""}`}
                onClick={() => setChoice(c.id)}>
                <Icon name={c.icon} filled={choice === c.id} />
                {c.label}
              </button>
            ))}
          </div>
          <textarea className="vp-comment" value={comment} onChange={(e) => setComment(e.target.value)}
            placeholder="Why? One line helps the post-mortem (optional)" maxLength={500} rows={2} />
          <div className="vp-actions">
            {mine && <span className="vp-status"><Icon name="how_to_vote" /> You voted {CHOICE_LABEL[mine.choice]}</span>}
            {mine && <button className="pt-btn" disabled={saving} onClick={withdraw}>Withdraw</button>}
            <button className="pt-btn pt-btn-primary" disabled={!choice || !changed || saving} onClick={submit}>
              {mine ? "Update vote" : "Submit vote"}
            </button>
          </div>
        </div>
      )}

      {status.voters.length > 0 && (
        <div className="vp-voters">
          <span>Voted:</span>
          {status.voters.map((v) => (
            <span key={v.user_id} className="vp-voter" title={v.name}>
              <span className="pt-avatar">{v.name[0]?.toUpperCase()}</span>{v.name}
            </span>
          ))}
        </div>
      )}

      {status.can_close && (
        <div className="vp-close">
          {closing ? (
            <>
              <textarea className="vp-comment" value={closeNote} onChange={(e) => setCloseNote(e.target.value)}
                placeholder="Committee note for the record, e.g. position size or what to revisit (optional)" rows={2} maxLength={2000} />
              <div className="vp-actions">
                <button className="pt-btn" onClick={() => setClosing(false)}>Cancel</button>
                <button className="pt-btn pt-btn-primary" disabled={saving} onClick={close}>Close vote and reveal result</button>
              </div>
            </>
          ) : (
            <button className="pt-btn" onClick={() => setClosing(true)}>
              <Icon name="gavel" /> Close vote
            </button>
          )}
        </div>
      )}

      {error && <p className="pt-error">{error}</p>}
    </section>
  );
}
