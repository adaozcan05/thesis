import { api } from "../api";
import useProjectStore from "../stores/projectStore";
import Tabs from "./ui/Tabs";
import SearchBar from "./SearchBar";
import ProjectOverview from "./ProjectOverview";
import ProjectBoard from "./ProjectBoard";

export default function ProjectView({
  projectId, projectName, projectRole, currentUserId,
  onOpenChat, onOpenDocument,
  onShowMembers, onShowActivity, onShowAI,
}) {
  const projectTab = useProjectStore((s) => s.projectTab);
  const setProjectTab = useProjectStore((s) => s.setProjectTab);

  return (
    <div className="project-view">
      <div className="project-view-header">
        <div className="project-view-header-left">
          <h2 className="project-view-title">{projectName}</h2>
        </div>
        <Tabs
          tabs={[
            { id: "overview", label: "Overview" },
            { id: "board", label: "Board" },
          ]}
          selected={projectTab}
          onSelect={setProjectTab}
          className="project-view-tabs"
        />
        <div className="project-view-header-right">
          <SearchBar projectId={projectId} onResultClick={() => {}} />
          <button className="board-action-btn" onClick={onShowActivity}>Activity</button>
          <button className="board-action-btn" onClick={onShowMembers}>Members</button>
          <button className="board-action-btn board-ai-btn" onClick={onShowAI}>AI</button>
          <button className="board-action-btn" onClick={() => api.exportProject(projectId)}>Export</button>
        </div>
      </div>

      {projectTab === "overview" && (
        <ProjectOverview
          projectId={projectId}
          projectName={projectName}
          projectRole={projectRole}
          onOpenChat={onOpenChat}
        />
      )}
      {projectTab === "board" && (
        <ProjectBoard
          projectId={projectId}
          projectName={projectName}
          projectRole={projectRole}
          currentUserId={currentUserId}
          onOpenChat={onOpenChat}
          onOpenDocument={onOpenDocument}
          onShowMembers={onShowMembers}
          onShowActivity={onShowActivity}
          onShowAI={onShowAI}
          hideHeader
        />
      )}
    </div>
  );
}
