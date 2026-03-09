import { useState } from "react";
import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import SearchBar from "./SearchBar";
import ThreadListView from "./ThreadListView";
import ProjectFeed from "./ProjectFeed";
import CanvasBoard from "./CanvasBoard";
import WhatShouldIDoModal from "./WhatShouldIDoModal";

export default function ProjectView({
  projectId, projectName, projectRole, currentUserId,
  onOpenChat, onOpenDocument,
  onShowMembers, onShowActivity, onShowAI,
}) {
  const projectTab = useProjectStore((s) => s.projectTab);
  const [showWsid, setShowWsid] = useState(false);

  return (
    <div className="project-view">
      {/* Minimal header — just actions, no tabs (tabs are in sidebar now) */}
      <div className="project-view-header">
        <div className="project-view-header-left">
          <h2 className="project-view-title">{projectName}</h2>
        </div>
        <div className="project-view-header-right">
          <SearchBar projectId={projectId} onResultClick={() => {}} />
          <button className="pv-action" onClick={() => setShowWsid(true)}>Focus</button>
          <button className="pv-action" onClick={onShowMembers}>Members</button>
          <button className="pv-action" onClick={onShowAI}>AI</button>
        </div>
      </div>

      {projectTab === "list" && (
        <ThreadListView
          projectId={projectId}
          projectRole={projectRole}
          currentUserId={currentUserId}
        />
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
          onOpenChat={onOpenChat}
          onOpenDocument={onOpenDocument}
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
