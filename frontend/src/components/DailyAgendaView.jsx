import { useState, useEffect, useMemo, useCallback } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";

const HOURS = Array.from({ length: 15 }, (_, i) => i + 8); // 08:00 – 22:00
const HOUR_HEIGHT = 80; // px per hour

function timeToMinutes(t) {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

function minutesToTop(minutes) {
  return ((minutes - 480) / 60) * HOUR_HEIGHT; // 480 = 08:00
}

function getSourceColor(source) {
  if (source === "task") return "var(--tc-tertiary, #9093ff)";
  if (source === "project_event") return "#34d399";
  return "#fb923c";
}

function getSourceLabel(source) {
  if (source === "task") return "Task";
  if (source === "project_event") return "Project Event";
  return "Personal";
}

// Generate time options in 15-min increments
const TIME_OPTIONS = (() => {
  const opts = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += 15) {
      const val = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
      const ampm = h < 12 ? "AM" : "PM";
      const label = `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
      opts.push({ value: val, label });
    }
  }
  return opts;
})();

function fmtDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function EventCreateModal({ initialDate, initialTime, projectId, projectRole, onSave, onClose }) {
  const [title, setTitle] = useState("");
  const [eventDate] = useState(initialDate);
  const [eventType, setEventType] = useState("milestone");
  const [startTime, setStartTime] = useState(initialTime || "");
  const [endTime, setEndTime] = useState("");
  const [description, setDescription] = useState("");
  const [isPersonal, setIsPersonal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("personnel");
  const [assigneeIds, setAssigneeIds] = useState([]);
  const [members, setMembers] = useState([]);

  const canCreateProject = projectRole !== "viewer";

  useEffect(() => {
    if (projectId) api.listMembers(projectId).then(setMembers).catch(() => {});
  }, [projectId]);

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      const data = {
        title: title.trim(),
        event_date: eventDate,
        description: description.trim() || undefined,
        start_time: startTime || undefined,
        end_time: endTime || undefined,
      };
      if (isPersonal) {
        await api.createPersonalEvent(data);
      } else {
        await api.createProjectEvent(projectId, { ...data, event_type: eventType, assignee_ids: assigneeIds });
      }
      onSave();
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ee-overlay" onClick={onClose}>
      <div className="ee-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <header className="ee-header">
          <div className="ee-header-left">
            <Icon name="architecture" className="ee-header-icon" />
            <div className="ee-header-text">
              <h1 className="ee-header-title">Event Editor</h1>
              <span className="ee-header-sub">NEW_EVENT</span>
            </div>
          </div>
          <div className="ee-header-right">
            <button className="ee-cancel-btn" onClick={onClose}>CANCEL</button>
            <button
              className="ee-deploy-btn"
              onClick={handleSave}
              disabled={saving || !title.trim()}
            >
              <Icon name="save" />
              {saving ? "SAVING..." : "DEPLOY"}
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="ee-body">
          {/* Designation */}
          <section className="ee-section">
            <div className="ee-label-row">
              <label className="ee-label">Designation</label>
              <span className="ee-label-tag">PRIME_TARGET</span>
            </div>
            <input
              className="ee-input-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Event Name..."
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && handleSave()}
            />
          </section>

          {/* Sequence Parameters */}
          <div className="ee-grid-2">
            <div className="ee-section">
              <label className="ee-label">Start Sequence</label>
              <div className="ee-time-row">
                <select className="ee-input ee-input-time" value={startTime} onChange={(e) => setStartTime(e.target.value)}>
                  <option value="">--:--</option>
                  {TIME_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>
            <div className="ee-section">
              <label className="ee-label">End Sequence</label>
              <div className="ee-time-row">
                <select className="ee-input ee-input-time" value={endTime} onChange={(e) => setEndTime(e.target.value)}>
                  <option value="">--:--</option>
                  {TIME_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Tabs: Personnel / Details / Context */}
          <div className="ee-section">
            <div className="ee-tabs">
              <button className={`ee-tab ${activeTab === "personnel" ? "active" : ""}`} onClick={() => setActiveTab("personnel")}>Personnel</button>
              <button className={`ee-tab ${activeTab === "details" ? "active" : ""}`} onClick={() => setActiveTab("details")}>Details</button>
              <button className={`ee-tab ${activeTab === "context" ? "active" : ""}`} onClick={() => setActiveTab("context")}>Context</button>
            </div>

            {activeTab === "personnel" && (
              <div className="ee-tab-content">
                {isPersonal ? (
                  <p className="ee-personnel-empty">Personnel assignment is only available for project events</p>
                ) : (
                  <>
                    <div className="ee-personnel-grid">
                      {assigneeIds.map((uid) => {
                        const m = members.find((mem) => mem.user_id === uid);
                        if (!m) return null;
                        const initial = (m.display_name || m.email)[0].toUpperCase();
                        const name = m.display_name || m.email.split("@")[0];
                        return (
                          <div key={uid} className="ee-person-card">
                            <div className="ee-person-avatar">{initial}</div>
                            <div className="ee-person-info">
                              <span className="ee-person-name">{name}</span>
                              <span className="ee-person-role">{m.role.toUpperCase()}</span>
                            </div>
                            <button className="ee-person-remove" onClick={() => setAssigneeIds((prev) => prev.filter((id) => id !== uid))}>
                              <Icon name="close" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    {members.filter((m) => !assigneeIds.includes(m.user_id)).length > 0 && (
                      <div className="ee-person-add-btn">
                        <Icon name="add" />
                        <select
                          className="ee-person-add-select"
                          value=""
                          onChange={(e) => {
                            const uid = parseInt(e.target.value);
                            if (uid && !assigneeIds.includes(uid)) setAssigneeIds((prev) => [...prev, uid]);
                          }}
                        >
                          <option value="">ASSIGN_PERSONNEL</option>
                          {members.filter((m) => !assigneeIds.includes(m.user_id)).map((m) => (
                            <option key={m.user_id} value={m.user_id}>
                              {m.display_name || m.email} ({m.role})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {assigneeIds.length === 0 && (
                      <p className="ee-personnel-empty">No personnel assigned to this event</p>
                    )}
                  </>
                )}
              </div>
            )}

            {activeTab === "details" && (
              <div className="ee-tab-content">
                <div className="ee-scope-row">
                  {canCreateProject && (
                    <button className={`ee-scope-btn ${!isPersonal ? "active" : ""}`} onClick={() => setIsPersonal(false)}>
                      <Icon name="folder" /> Project
                    </button>
                  )}
                  <button className={`ee-scope-btn ${isPersonal ? "active" : ""}`} onClick={() => setIsPersonal(true)}>
                    <Icon name="person" /> Personal
                  </button>
                </div>

                {!isPersonal && (
                  <div className="ee-field">
                    <label className="ee-label">Classification</label>
                    <select className="ee-input" value={eventType} onChange={(e) => setEventType(e.target.value)}>
                      <option value="milestone">Milestone</option>
                      <option value="meeting">Meeting</option>
                      <option value="deadline">Deadline</option>
                      <option value="custom">Custom</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {activeTab === "context" && (
              <div className="ee-tab-content">
                <div className="ee-field">
                  <label className="ee-label">Description</label>
                  <textarea
                    className="ee-input ee-textarea"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Additional context..."
                    rows={3}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <footer className="ee-footer">
          <div className="ee-footer-left">
            <span className="ee-footer-dot" />
            <span className="ee-footer-status">SYNC_READY</span>
          </div>
          <div className="ee-footer-right">
            <Icon name="smart_toy" className="ee-footer-ai-icon" />
            <span className="ee-footer-ai-label">AI_DRAFT</span>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default function DailyAgendaView({ projectId, projectName, projectRole }) {
  const selectedDate = useProjectStore((s) => s.selectedDate);
  const goBack = useProjectStore((s) => s.goBack);
  const openDailyAgenda = useProjectStore((s) => s.openDailyAgenda);

  const [calData, setCalData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createTime, setCreateTime] = useState("");

  const date = selectedDate || fmtDate(new Date());
  const dateObj = new Date(date + "T00:00");
  const monthStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}`;

  const fetchData = useCallback(() => {
    setLoading(true);
    api.getProjectCalendar(projectId, monthStr)
      .then(setCalData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [projectId, monthStr]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const dayEvents = useMemo(() => {
    if (!calData) return [];
    const all = [...(calData.tasks || []), ...(calData.project_events || []), ...(calData.personal_events || [])];
    return all.filter((ev) => ev.event_date === date);
  }, [calData, date]);

  const timedEvents = useMemo(() => {
    return dayEvents
      .filter((ev) => ev.start_time)
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [dayEvents]);

  const allDayEvents = useMemo(() => {
    return dayEvents.filter((ev) => !ev.start_time);
  }, [dayEvents]);

  const dateLabel = dateObj.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const isToday = date === fmtDate(new Date());

  const goDay = (offset) => {
    const d = new Date(date + "T00:00");
    d.setDate(d.getDate() + offset);
    openDailyAgenda(fmtDate(d));
  };

  const handleTimelineClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const minutes = Math.floor(y / HOUR_HEIGHT) * 60 + 480;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    setCreateTime(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    setShowCreate(true);
  };

  const handleDeleteEvent = async (item) => {
    try {
      if (item.source === "project_event") {
        await api.deleteProjectEvent(projectId, item.id);
      } else if (item.source === "personal_event") {
        await api.deletePersonalEvent(item.id);
      }
      setSelectedEvent(null);
      fetchData();
    } catch (err) {
      console.error(err);
    }
  };

  const canEdit = projectRole !== "viewer";

  return (
    <div className="da">
      {/* Header */}
      <div className="da-header">
        <div className="da-header-left">
          <button className="da-nav-btn" onClick={goBack} title="Back to Calendar">
            <Icon name="arrow_back" />
          </button>
          <div className="da-header-info">
            <h1 className="da-date-title">{dateLabel}</h1>
            <p className="da-date-meta">
              <span className="da-meta-dot" />
              {dayEvents.length} event{dayEvents.length !== 1 ? "s" : ""} scheduled
            </p>
          </div>
        </div>
        <div className="da-header-right">
          <div className="da-day-nav">
            <button className="da-nav-btn" onClick={() => goDay(-1)} title="Previous Day">
              <Icon name="chevron_left" />
            </button>
            {!isToday && (
              <button className="da-today-btn" onClick={() => openDailyAgenda(fmtDate(new Date()))}>
                Today
              </button>
            )}
            <button className="da-nav-btn" onClick={() => goDay(1)} title="Next Day">
              <Icon name="chevron_right" />
            </button>
          </div>
          {canEdit && (
            <button className="da-create-btn" onClick={() => { setCreateTime(""); setShowCreate(true); }}>
              <Icon name="add" />
              <span>New Event</span>
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="da-content">
        {/* Timeline */}
        <div className="da-timeline-wrap">
          {loading ? (
            <div className="da-loading">Loading...</div>
          ) : (
            <>
              {/* All Day */}
              {allDayEvents.length > 0 && (
                <div className="da-allday">
                  <span className="da-allday-label">All Day</span>
                  <div className="da-allday-items">
                    {allDayEvents.map((ev) => (
                      <button
                        key={`${ev.source}-${ev.id}`}
                        className={`da-allday-chip ${selectedEvent?.id === ev.id && selectedEvent?.source === ev.source ? "da-allday-chip--active" : ""} ${ev.done ? "da-allday-chip--done" : ""}`}
                        style={{ borderColor: getSourceColor(ev.source) }}
                        onClick={() => setSelectedEvent(ev)}
                      >
                        <span className="da-allday-dot" style={{ background: getSourceColor(ev.source) }} />
                        {ev.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Timeline grid */}
              <div className="da-timeline" onClick={canEdit ? handleTimelineClick : undefined}>
                {/* Hour markers */}
                <div className="da-hours">
                  {HOURS.map((h) => (
                    <div key={h} className="da-hour-mark" style={{ height: HOUR_HEIGHT }}>
                      <span className="da-hour-label">{String(h).padStart(2, "0")}:00</span>
                    </div>
                  ))}
                </div>

                {/* Grid lines + events */}
                <div className="da-grid-area">
                  {/* Grid lines */}
                  {HOURS.map((h) => (
                    <div key={h} className="da-grid-line" style={{ top: (h - 8) * HOUR_HEIGHT }} />
                  ))}

                  {/* Now indicator */}
                  {isToday && (() => {
                    const now = new Date();
                    const nowMin = now.getHours() * 60 + now.getMinutes();
                    if (nowMin >= 480 && nowMin <= 1320) {
                      return (
                        <div className="da-now" style={{ top: minutesToTop(nowMin) }}>
                          <div className="da-now-dot" />
                          <div className="da-now-line" />
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {/* Event blocks */}
                  {timedEvents.map((ev) => {
                    const startMin = timeToMinutes(ev.start_time);
                    const endMin = ev.end_time ? timeToMinutes(ev.end_time) : startMin + 60;
                    const top = minutesToTop(startMin);
                    const height = Math.max(30, ((endMin - startMin) / 60) * HOUR_HEIGHT);
                    const color = getSourceColor(ev.source);
                    const isSelected = selectedEvent?.id === ev.id && selectedEvent?.source === ev.source;

                    return (
                      <div
                        key={`${ev.source}-${ev.id}`}
                        className={`da-block ${ev.done ? "da-block--done" : ""} ${isSelected ? "da-block--selected" : ""}`}
                        style={{ top, height, borderLeftColor: color, background: `color-mix(in srgb, ${color} 8%, transparent)` }}
                        onClick={(e) => { e.stopPropagation(); setSelectedEvent(ev); }}
                      >
                        <div className="da-block-header">
                          <span className="da-block-type" style={{ color }}>{getSourceLabel(ev.source)}</span>
                          <span className="da-block-time">{ev.start_time}{ev.end_time ? ` — ${ev.end_time}` : ""}</span>
                        </div>
                        <h4 className={`da-block-title ${ev.done ? "da-block-title--done" : ""}`}>{ev.title}</h4>
                        {ev.description && height > 60 && (
                          <p className="da-block-desc">{ev.description}</p>
                        )}
                      </div>
                    );
                  })}

                  {/* Empty state */}
                  {dayEvents.length === 0 && (
                    <div className="da-empty">
                      <Icon name="event_available" className="da-empty-icon" />
                      <p>No events scheduled</p>
                      {canEdit && <p className="da-empty-hint">Click anywhere on the timeline to create an event</p>}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sidebar */}
        <div className="da-sidebar">
          {selectedEvent ? (
            <div className="da-detail">
              <div className="da-detail-top">
                <span className="da-detail-label">Selected Event</span>
                <button className="da-detail-close" onClick={() => setSelectedEvent(null)}>
                  <Icon name="close" />
                </button>
              </div>
              <h2 className="da-detail-title">{selectedEvent.title}</h2>
              <div className="da-detail-badges">
                <span className="da-detail-badge" style={{ background: `color-mix(in srgb, ${getSourceColor(selectedEvent.source)} 20%, transparent)`, color: getSourceColor(selectedEvent.source) }}>
                  {getSourceLabel(selectedEvent.source)}
                </span>
                {selectedEvent.event_type && (
                  <span className="da-detail-badge da-detail-badge--type">{selectedEvent.event_type}</span>
                )}
                {selectedEvent.done && (
                  <span className="da-detail-badge da-detail-badge--done">Completed</span>
                )}
              </div>

              <div className="da-detail-fields">
                {selectedEvent.start_time && (
                  <div className="da-detail-field">
                    <span className="da-detail-field-label">Time</span>
                    <div className="da-detail-field-value">
                      <Icon name="schedule" />
                      {selectedEvent.start_time}{selectedEvent.end_time ? ` — ${selectedEvent.end_time}` : ""}
                    </div>
                  </div>
                )}
                {selectedEvent.thread_title && (
                  <div className="da-detail-field">
                    <span className="da-detail-field-label">Thread</span>
                    <div className="da-detail-field-value">
                      <Icon name="alt_route" />
                      {selectedEvent.thread_title}
                    </div>
                  </div>
                )}
                {selectedEvent.assignee_email && (
                  <div className="da-detail-field">
                    <span className="da-detail-field-label">Assigned To</span>
                    <div className="da-detail-field-value">
                      <Icon name="person" />
                      {selectedEvent.assignee_email.split("@")[0]}
                    </div>
                  </div>
                )}
                {selectedEvent.assignees && selectedEvent.assignees.length > 0 && (
                  <div className="da-detail-field">
                    <span className="da-detail-field-label">Personnel</span>
                    <div className="da-detail-personnel">
                      {selectedEvent.assignees.map((a) => (
                        <div key={a.user_id} className="da-personnel-chip">
                          <span className="da-personnel-avatar">
                            {(a.display_name || a.email)[0].toUpperCase()}
                          </span>
                          <span>{a.display_name || a.email.split("@")[0]}</span>
                          <span className="da-personnel-role">{a.role.toUpperCase()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {selectedEvent.description && (
                <div className="da-detail-section">
                  <span className="da-detail-section-label">Description</span>
                  <p className="da-detail-section-text">{selectedEvent.description}</p>
                </div>
              )}

              {/* Actions */}
              {((selectedEvent.source === "personal_event") ||
                (selectedEvent.source === "project_event" && canEdit)) && (
                <div className="da-detail-actions">
                  <button className="da-detail-delete" onClick={() => handleDeleteEvent(selectedEvent)}>
                    <Icon name="delete_outline" />
                    Delete Event
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="da-sidebar-empty">
              <Icon name="touch_app" className="da-sidebar-empty-icon" />
              <p>Select an event to view details</p>
            </div>
          )}
        </div>
      </div>

      {/* Event Create Modal */}
      {showCreate && (
        <EventCreateModal
          initialDate={date}
          initialTime={createTime}
          projectId={projectId}
          projectRole={projectRole}
          onSave={() => { setShowCreate(false); fetchData(); }}
          onClose={() => setShowCreate(false)}
        />
      )}
    </div>
  );
}
