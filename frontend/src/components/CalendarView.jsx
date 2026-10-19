import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";

const DAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year, month) {
  const day = new Date(year, month, 1).getDay();
  return day === 0 ? 6 : day - 1;
}

function getWeekDates(d) {
  const date = new Date(d);
  const dayIdx = date.getDay() === 0 ? 6 : date.getDay() - 1;
  const monday = new Date(date);
  monday.setDate(date.getDate() - dayIdx);
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const dd = new Date(monday);
    dd.setDate(monday.getDate() + i);
    dates.push(dd);
  }
  return dates;
}

function fmtDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const EVENT_TYPE_ICONS = {
  milestone: "flag",
  meeting: "groups",
  deadline: "timer",
  custom: "event",
};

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

// ── Event Editor Modal ──
function EventModal({ projectId, projectRole, initialDate, onSave, onClose }) {
  const [title, setTitle] = useState("");
  const [eventDate, setEventDate] = useState(initialDate || fmtDate(new Date()));
  const [eventType, setEventType] = useState("milestone");
  const [startTime, setStartTime] = useState("");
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
        await api.createProjectEvent(projectId, {
          ...data,
          event_type: eventType,
          assignee_ids: assigneeIds,
        });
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
                <input
                  type="date"
                  className="ee-input ee-input-date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                />
                <select className="ee-input ee-input-time" value={startTime} onChange={(e) => setStartTime(e.target.value)}>
                  <option value="">--:--</option>
                  {TIME_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>
            <div className="ee-section">
              <label className="ee-label">End Sequence</label>
              <div className="ee-time-row">
                <input
                  type="date"
                  className="ee-input ee-input-date"
                  value={eventDate}
                  readOnly
                />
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
                {/* Scope */}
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

                {/* Event Type */}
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

// ── Month Grid ──
function MonthGrid({ viewYear, viewMonth, dayEventsMap, today, onDayClick }) {
  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfWeek(viewYear, viewMonth);
  const todayDay =
    today.getFullYear() === viewYear && today.getMonth() === viewMonth
      ? today.getDate()
      : null;

  // Previous month trailing days
  const prevMonthDays = getDaysInMonth(
    viewMonth === 0 ? viewYear - 1 : viewYear,
    viewMonth === 0 ? 11 : viewMonth - 1
  );

  const cells = [];
  for (let i = firstDay - 1; i >= 0; i--)
    cells.push({ day: prevMonthDays - i, other: true });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, other: false });
  const remaining = 7 - (cells.length % 7);
  if (remaining < 7)
    for (let d = 1; d <= remaining; d++) cells.push({ day: d, other: true });

  return (
    <div className="cal-month">
      <div className="cal-weekday-row">
        {DAYS_SHORT.map((d) => (
          <span key={d} className="cal-weekday-label">
            {d}
          </span>
        ))}
      </div>
      <div className="cal-month-grid">
        {cells.map((cell, i) => {
          const events = !cell.other ? dayEventsMap[cell.day] || [] : [];
          const show = events.slice(0, 3);
          const more = events.length - 3;
          return (
            <div
              key={i}
              className={`cal-day-cell${cell.other ? " other-month" : ""}${cell.day === todayDay && !cell.other ? " today" : ""}`}
              onClick={() => !cell.other && onDayClick(cell.day)}
            >
              <div className="cal-day-number">{cell.day}</div>
              {show.map((ev, j) => (
                <div
                  key={j}
                  className={`cal-event-chip cal-event-chip--${ev.source}${ev.done ? " done" : ""}`}
                >
                  {ev.title}
                </div>
              ))}
              {more > 0 && (
                <div className="cal-more-label">+{more} more</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Week View ──
function WeekView({ viewYear, viewMonth, allEvents, today, onDayClick }) {
  const weekDates = getWeekDates(today);

  const dateEventsMap = useMemo(() => {
    const map = {};
    for (const ev of allEvents) {
      const key = ev.event_date;
      if (!map[key]) map[key] = [];
      map[key].push(ev);
    }
    return map;
  }, [allEvents]);

  return (
    <div className="cal-week">
      <div className="cal-weekday-row">
        {weekDates.map((d, i) => (
          <span
            key={i}
            className={`cal-weekday-label${fmtDate(d) === fmtDate(today) ? " cal-weekday-today" : ""}`}
          >
            {DAYS_SHORT[i]} {d.getDate()}
          </span>
        ))}
      </div>
      <div className="cal-week-grid">
        {weekDates.map((d, i) => {
          const key = fmtDate(d);
          const events = dateEventsMap[key] || [];
          return (
            <div
              key={i}
              className={`cal-week-day${fmtDate(d) === fmtDate(today) ? " today" : ""}`}
              onClick={() => onDayClick(d.getDate())}
            >
              {events.map((ev, j) => (
                <div
                  key={j}
                  className={`cal-event-chip cal-event-chip--${ev.source}${ev.done ? " done" : ""}`}
                >
                  {ev.start_time && (
                    <span className="cal-event-chip-time">
                      {ev.start_time}
                    </span>
                  )}
                  {ev.title}
                </div>
              ))}
              {events.length === 0 && (
                <div className="cal-week-empty">No events</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Agenda View ──
function AgendaView({ allEvents, viewYear, viewMonth, projectId, projectRole, onDelete, onRefresh }) {
  const grouped = useMemo(() => {
    const map = {};
    for (const ev of allEvents) {
      if (!map[ev.event_date]) map[ev.event_date] = [];
      map[ev.event_date].push(ev);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [allEvents]);

  const handleDelete = async (item) => {
    if (!window.confirm("Delete this event?")) return;
    try {
      if (item.source === "project_event") {
        await api.deleteProjectEvent(projectId, item.id);
      } else if (item.source === "personal_event") {
        await api.deletePersonalEvent(item.id);
      }
      onRefresh();
    } catch (err) {
      console.error(err);
    }
  };

  const canEdit = projectRole !== "viewer";

  if (grouped.length === 0) {
    return (
      <div className="cal-agenda cal-agenda-empty">
        <Icon name="event_busy" className="cal-agenda-empty-icon" />
        <p>No events this month</p>
      </div>
    );
  }

  return (
    <div className="cal-agenda">
      {grouped.map(([dateStr, items]) => (
        <div key={dateStr} className="cal-agenda-day">
          <div className="cal-agenda-date">
            {new Date(dateStr + "T00:00").toLocaleDateString("en-US", {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}
          </div>
          {items.map((item, i) => (
            <div key={i} className="cal-agenda-item">
              <span
                className="cal-agenda-dot"
                style={{
                  background:
                    item.source === "task"
                      ? "var(--tc-tertiary)"
                      : item.source === "project_event"
                        ? "#34d399"
                        : "#fb923c",
                }}
              />
              <div className="cal-agenda-info">
                <span
                  className={`cal-agenda-title${item.done ? " done" : ""}`}
                >
                  {item.title}
                </span>
                {item.description && (
                  <span className="cal-agenda-desc">{item.description}</span>
                )}
              </div>
              <div className="cal-agenda-right">
                {item.start_time && (
                  <span className="cal-agenda-meta">{item.start_time}</span>
                )}
                {item.source === "task" && item.thread_title && (
                  <span className="cal-agenda-meta">{item.thread_title}</span>
                )}
                {item.event_type && (
                  <span className="cal-agenda-badge">{item.event_type}</span>
                )}
                {(item.source === "personal_event" ||
                  (item.source === "project_event" && canEdit)) && (
                  <button
                    className="cal-agenda-del"
                    onClick={() => handleDelete(item)}
                    title="Delete"
                  >
                    <Icon name="close" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ── Main CalendarView ──
export default function CalendarView({ projectId, projectName, projectRole }) {
  const openDailyAgenda = useProjectStore((s) => s.openDailyAgenda);
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [viewMode, setViewMode] = useState("month");
  const [calData, setCalData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [createDate, setCreateDate] = useState(null);
  const [activeLayer, setActiveLayer] = useState("all");

  const monthStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;

  const fetchCalendar = useCallback(() => {
    setLoading(true);
    api
      .getProjectCalendar(projectId, monthStr)
      .then(setCalData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [projectId, monthStr]);

  useEffect(() => {
    fetchCalendar();
  }, [fetchCalendar]);

  const allEvents = useMemo(() => {
    if (!calData) return [];
    let items = [];
    if (activeLayer === "all" || activeLayer === "tasks")
      items.push(...calData.tasks);
    if (activeLayer === "all" || activeLayer === "project")
      items.push(...calData.project_events);
    if (activeLayer === "all" || activeLayer === "personal")
      items.push(...calData.personal_events);
    items.sort((a, b) => a.event_date.localeCompare(b.event_date));
    return items;
  }, [calData, activeLayer]);

  const dayEventsMap = useMemo(() => {
    const map = {};
    for (const item of allEvents) {
      const d = new Date(item.event_date).getDate();
      if (!map[d]) map[d] = [];
      map[d].push(item);
    }
    return map;
  }, [allEvents]);

  const goPrev = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNext = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
  };

  const monthLabel = new Date(viewYear, viewMonth).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
  });

  const handleDayClick = (day) => {
    const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    openDailyAgenda(dateStr);
  };

  const totalEvents =
    (calData?.tasks?.length || 0) +
    (calData?.project_events?.length || 0) +
    (calData?.personal_events?.length || 0);

  return (
    <div className="cal">
      {/* Header */}
      <div className="cal-header">
        <div className="cal-header-left">
          <button className="cal-nav-btn" onClick={goPrev}>
            <Icon name="chevron_left" />
          </button>
          <h2 className="cal-month-title">{monthLabel}</h2>
          <button className="cal-nav-btn" onClick={goNext}>
            <Icon name="chevron_right" />
          </button>
          <button className="cal-today-btn" onClick={goToday}>
            Today
          </button>
        </div>

        <div className="cal-header-center">
          <div className="cal-layers">
            {[
              { key: "all", label: "All", count: totalEvents },
              { key: "tasks", label: "Tasks", count: calData?.tasks?.length || 0 },
              { key: "project", label: "Events", count: calData?.project_events?.length || 0 },
              { key: "personal", label: "Personal", count: calData?.personal_events?.length || 0 },
            ].map((layer) => (
              <button
                key={layer.key}
                className={`cal-layer-chip ${activeLayer === layer.key ? "active" : ""}`}
                onClick={() => setActiveLayer(layer.key)}
              >
                {layer.label}
                {layer.count > 0 && (
                  <span className="cal-layer-count">{layer.count}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="cal-header-right">
          <div className="cal-view-toggle">
            {["month", "week", "agenda"].map((mode) => (
              <button
                key={mode}
                className={`cal-view-btn ${viewMode === mode ? "active" : ""}`}
                onClick={() => setViewMode(mode)}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
          {projectRole !== "viewer" && (
            <button
              className="cal-create-btn"
              onClick={() => {
                setCreateDate(null);
                setShowCreate(true);
              }}
            >
              <Icon name="add" />
              <span>Add Event</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {loading && !calData ? (
        <div className="cal-loading">Loading calendar...</div>
      ) : viewMode === "month" ? (
        <MonthGrid
          viewYear={viewYear}
          viewMonth={viewMonth}
          dayEventsMap={dayEventsMap}
          today={today}
          onDayClick={handleDayClick}
        />
      ) : viewMode === "week" ? (
        <WeekView
          viewYear={viewYear}
          viewMonth={viewMonth}
          allEvents={allEvents}
          today={today}
          onDayClick={handleDayClick}
        />
      ) : (
        <AgendaView
          allEvents={allEvents}
          viewYear={viewYear}
          viewMonth={viewMonth}
          projectId={projectId}
          projectRole={projectRole}
          onRefresh={fetchCalendar}
        />
      )}

      {/* Create modal */}
      {showCreate && (
        <EventModal
          projectId={projectId}
          projectRole={projectRole}
          initialDate={createDate}
          onSave={() => {
            setShowCreate(false);
            fetchCalendar();
          }}
          onClose={() => setShowCreate(false)}
        />
      )}
    </div>
  );
}
