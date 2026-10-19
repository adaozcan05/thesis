import { useState, useEffect, useMemo } from "react";
import { api } from "../api";
import Icon from "./Icon";

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year, month) {
  const day = new Date(year, month, 1).getDay();
  return day === 0 ? 6 : day - 1;
}

export default function MiniCalendar({ projectId }) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [calData, setCalData] = useState(null);
  const [selectedDay, setSelectedDay] = useState(null);

  const monthStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;

  useEffect(() => {
    if (!projectId) return;
    api.getProjectCalendar(projectId, monthStr).then(setCalData).catch(() => {});
  }, [projectId, monthStr]);

  const dayEventsMap = useMemo(() => {
    if (!calData) return {};
    const map = {};
    const all = [
      ...calData.tasks.map((e) => ({ ...e, _source: "task" })),
      ...calData.project_events.map((e) => ({ ...e, _source: "project_event" })),
      ...calData.personal_events.map((e) => ({ ...e, _source: "personal_event" })),
    ];
    for (const item of all) {
      const d = new Date(item.event_date).getDate();
      if (!map[d]) map[d] = [];
      map[d].push(item);
    }
    return map;
  }, [calData]);

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfWeek(viewYear, viewMonth);
  const todayDay =
    today.getFullYear() === viewYear && today.getMonth() === viewMonth
      ? today.getDate()
      : null;

  const goPrev = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
    setSelectedDay(null);
  };

  const goNext = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
    setSelectedDay(null);
  };

  const monthLabel = new Date(viewYear, viewMonth).toLocaleString("en-US", {
    month: "short",
    year: "numeric",
  });

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="mini-cal">
      <div className="mini-cal-header">
        <button className="mini-cal-nav" onClick={goPrev}>
          <Icon name="chevron_left" />
        </button>
        <span className="mini-cal-month">{monthLabel}</span>
        <button className="mini-cal-nav" onClick={goNext}>
          <Icon name="chevron_right" />
        </button>
      </div>
      <div className="mini-cal-weekdays">
        {DAYS.map((d) => (
          <span key={d} className="mini-cal-wd">
            {d}
          </span>
        ))}
      </div>
      <div className="mini-cal-grid">
        {cells.map((day, i) => (
          <div
            key={i}
            className={`mini-cal-cell${day === todayDay ? " today" : ""}${day === selectedDay ? " selected" : ""}${!day ? " empty" : ""}`}
            onClick={() =>
              day && setSelectedDay(day === selectedDay ? null : day)
            }
          >
            {day && <span className="mini-cal-day">{day}</span>}
            {day && dayEventsMap[day] && (
              <div className="mini-cal-dots">
                {dayEventsMap[day].some((e) => e._source === "task") && (
                  <span className="mini-cal-dot dot-task" />
                )}
                {dayEventsMap[day].some(
                  (e) => e._source === "project_event"
                ) && <span className="mini-cal-dot dot-project" />}
                {dayEventsMap[day].some(
                  (e) => e._source === "personal_event"
                ) && <span className="mini-cal-dot dot-personal" />}
              </div>
            )}
          </div>
        ))}
      </div>
      {selectedDay && dayEventsMap[selectedDay] && (
        <div className="mini-cal-popover">
          <div className="mini-cal-popover-title">
            {new Date(viewYear, viewMonth, selectedDay).toLocaleDateString(
              "en-US",
              { weekday: "short", month: "short", day: "numeric" }
            )}
          </div>
          {dayEventsMap[selectedDay].map((item, i) => (
            <div
              key={i}
              className={`mini-cal-event mini-cal-event--${item._source}`}
            >
              <span className="mini-cal-event-dot" />
              <span className="mini-cal-event-title">{item.title}</span>
              {item.start_time && (
                <span className="mini-cal-event-time">{item.start_time}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
