import { useState } from "react";
import useProjectStore from "../stores/projectStore";
import Icon from "./Icon";
import PitchList from "./PitchList";
import WatchlistView from "./WatchlistView";
import DecisionsView from "./DecisionsView";
import PortfolioView from "./PortfolioView";
import ProjectFeed from "./ProjectFeed";
import CanvasBoard from "./CanvasBoard";
import WhatShouldIDoModal from "./WhatShouldIDoModal";

export default function ProjectView({
  projectId, projectName, projectRole, currentUserId,
  onOpenChat, onOpenDocument,
  onShowMembers, onShowActivity, onShowAI,
}) {
  const projectTab = useProjectStore((s) => s.projectTab);
  const goBack = useProjectStore((s) => s.goBack);
  const [showWsid, setShowWsid] = useState(false);

  const tabLabel = { list: "Pitches", watchlist: "Watchlist", decisions: "Decisions", portfolio: "Portfolio", board: "Board" }[projectTab] || "Feed";

  return (
    <div className="pv">
      {/* Workspace header */}
      <header className="pv-header">
        <div className="pv-header-left">
          <button className="pv-back" onClick={goBack} title="Go Back">
            <Icon name="arrow_back" />
          </button>
          <h1 className="pv-title">{tabLabel}</h1>
          <div className="pv-divider" />
          <div className="pv-project-badge">
            <span className="pv-project-dot" />
            <span className="pv-project-name">{projectName}</span>
          </div>
        </div>
        <div className="pv-header-right">
          <button className="pv-action" onClick={() => setShowWsid(true)}>
            <Icon name="target" />
            <span>Focus</span>
          </button>
          <button className="pv-action" onClick={onShowMembers}>
            <Icon name="group" />
            <span>Members</span>
          </button>
          <button className="pv-action" onClick={onShowAI}>
            <Icon name="auto_awesome" />
            <span>AI</span>
          </button>
        </div>
      </header>

      {projectTab === "list" && (
        <PitchList
          projectId={projectId}
          projectName={projectName}
          projectRole={projectRole}
        />
      )}
      {projectTab === "watchlist" && (
        <WatchlistView
          projectId={projectId}
          projectName={projectName}
          projectRole={projectRole}
        />
      )}
      {projectTab === "decisions" && (
        <DecisionsView projectId={projectId} projectName={projectName} />
      )}
      {projectTab === "portfolio" && (
        <PortfolioView projectId={projectId} projectName={projectName} projectRole={projectRole} />
      )}
      {projectTab === "feed" && (
        <ProjectFeed
          projectId={projectId}
          projectName={projectName}
          projectRole={projectRole}
          currentUserId={currentUserId}
        />
      )}
      {projectTab === "board" && (
        <CanvasBoard
          projectId={projectId}
          projectName={projectName}
          projectRole={projectRole}
          currentUserId={currentUserId}
        />
      )}

      {showWsid && (
        <WhatShouldIDoModal
          projectId={projectId}
          onClose={() => setShowWsid(false)}
        />
      )}
    </div>
  );
}
