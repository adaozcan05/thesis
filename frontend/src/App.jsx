import { useState, useEffect, useCallback } from "react";
import { api, setAuthErrorHandler } from "./api";
import AuthPage from "./components/AuthPage";
import Sidebar from "./components/Sidebar";
import Dashboard from "./components/Dashboard";
import ProjectBoard from "./components/ProjectBoard";
import ChannelTabs from "./components/ChannelTabs";
import ChannelView from "./components/ChannelView";
import DocumentEditor from "./components/DocumentEditor";
import AiPopup from "./components/AiPopup";
import ProfilePage from "./components/ProfileModal";
import ProjectMembers from "./components/ProjectMembers";
import ActivityFeed from "./components/ActivityFeed";
import OnboardingTour from "./components/OnboardingTour";
import "./index.css";

function App() {
  const [loggedIn, setLoggedIn] = useState(api.isLoggedIn());
  const [user, setUser] = useState(null);
  const [projects, setProjects] = useState([]);

  // Navigation: "dashboard" | "project" | "chat" | "document"
  const [view, setView] = useState("dashboard");
  const [projectId, setProjectId] = useState(null);
  const [projectName, setProjectName] = useState("");
  const [projectRole, setProjectRole] = useState(null);
  const [threadId, setThreadId] = useState(null);
  const [channelId, setChannelId] = useState(null);
  const [channelType, setChannelType] = useState(null);
  const [documentId, setDocumentId] = useState(null);
  const [channels, setChannels] = useState([]);
  const [scrollToMessageId, setScrollToMessageId] = useState(null);

  // UI state
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(
    () => !localStorage.getItem("onboarding_done")
  );
  const [theme, setTheme] = useState(
    () => localStorage.getItem("theme") || "dark"
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    setAuthErrorHandler(() => {
      setLoggedIn(false);
      setUser(null);
    });
  }, []);

  useEffect(() => {
    if (loggedIn) {
      api.getMe().then(setUser).catch(() => {
        setLoggedIn(false);
        api.logout();
      });
      api.listProjects().then(setProjects).catch(console.error);
    }
  }, [loggedIn]);

  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === "Escape") {
        if (showAI) setShowAI(false);
        if (showMembers) setShowMembers(false);
        if (showActivity) setShowActivity(false);
      }
    },
    [showAI, showMembers, showActivity]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const handleLogin = () => setLoggedIn(true);

  const handleLogout = () => {
    api.logout();
    setLoggedIn(false);
    setUser(null);
    setProjects([]);
    setView("dashboard");
    setProjectId(null);
  };

  const handleCreateProject = async (name) => {
    try {
      const p = await api.createProject(name);
      setProjects((prev) => [...prev, p]);
      handleSelectProject(p.id, p.name, "owner");
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteProject = async (id) => {
    try {
      await api.deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (projectId === id) handleHome();
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectProject = (id, name, role) => {
    setProjectId(id);
    setProjectName(name);
    setProjectRole(role || "owner");
    setView("project");
    setChannelId(null);
    setDocumentId(null);
    closeAllPanels();
  };

  const handleHome = () => {
    setView("dashboard");
    setProjectId(null);
    setChannelId(null);
    setDocumentId(null);
    closeAllPanels();
  };

  const handleOpenChat = (chId, thId, chName) => {
    setChannelId(chId);
    setThreadId(thId);
    setChannelType("ai_chat");
    setView("chat");
    localStorage.setItem("last_chat", JSON.stringify({
      channelId: chId, threadId: thId, channelName: chName || "",
      projectId, projectName, projectRole,
    }));
  };

  useEffect(() => {
    const handler = (e) => {
      const d = e.detail;
      if (d?.channelId) {
        setProjectId(d.projectId);
        setProjectName(d.projectName);
        setProjectRole(d.projectRole);
        setChannelId(d.channelId);
        setThreadId(d.threadId);
        setChannelType("ai_chat");
        setView("chat");
      }
    };
    window.addEventListener("resume-chat", handler);
    return () => window.removeEventListener("resume-chat", handler);
  }, []);

  const handleOpenDocument = (docId, thId) => {
    setDocumentId(docId);
    setThreadId(thId);
    setView("document");
  };

  const handleBackToBoard = () => {
    setView("project");
    setChannelId(null);
    setDocumentId(null);
  };

  const closeAllPanels = () => {
    setShowAI(false);
    setShowMembers(false);
    setShowActivity(false);
  };

  if (!loggedIn) {
    return <AuthPage onLogin={handleLogin} />;
  }

  if (showProfile) {
    return (
      <ProfilePage
        user={user}
        onBack={() => setShowProfile(false)}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <div className="app-layout">
      <Sidebar
        user={user}
        projects={projects}
        projectId={projectId}
        onSelectProject={handleSelectProject}
        onHome={handleHome}
        onLogout={handleLogout}
        onDeleteProject={handleDeleteProject}
        onCreateProject={handleCreateProject}
        theme={theme}
        onThemeToggle={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onShowProfile={() => setShowProfile(true)}
      />

      <div className="main-content">
        {view === "dashboard" && (
          <Dashboard
            user={user}
            projects={projects}
            onSelectProject={handleSelectProject}
            onCreateProject={handleCreateProject}
          />
        )}

        {view === "project" && projectId && (
          <ProjectBoard
            projectId={projectId}
            projectName={projectName}
            projectRole={projectRole}
            onOpenChat={handleOpenChat}
            onOpenDocument={handleOpenDocument}
            onShowMembers={() => setShowMembers(true)}
            onShowActivity={() => setShowActivity(true)}
            onShowAI={() => setShowAI(true)}
          />
        )}

        {view === "chat" && channelId && (
          <div className="chat-view">
            <div className="chat-view-header">
              <button className="back-btn" onClick={handleBackToBoard}>
                &larr; Board
              </button>
              {threadId && (
                <ChannelTabs
                  threadId={threadId}
                  selected={channelId}
                  onSelect={(id) => {
                    setChannelId(id);
                    const ch = channels.find((c) => c.id === id);
                    setChannelType(ch?.type || "ai_chat");
                  }}
                  onChannelsLoaded={setChannels}
                />
              )}
            </div>
            <ChannelView
              channelId={channelId}
              channelType={channelType}
              scrollToMessageId={scrollToMessageId}
              onScrollComplete={() => setScrollToMessageId(null)}
            />
          </div>
        )}

        {view === "document" && documentId && (
          <DocumentEditor documentId={documentId} onBack={handleBackToBoard} />
        )}
      </div>

      {/* AI Popup */}
      {showAI && projectId && (
        <>
          <div className="popup-overlay" onClick={closeAllPanels} />
          <AiPopup
            projectId={projectId}
            onClose={() => setShowAI(false)}
            onCitationClick={(id) => {
              setScrollToMessageId(id);
              setShowAI(false);
            }}
          />
        </>
      )}

      {/* Members Popup */}
      {showMembers && projectId && (
        <>
          <div className="popup-overlay" onClick={closeAllPanels} />
          <div className="popup-panel">
            <ProjectMembers projectId={projectId} userRole={projectRole} />
          </div>
        </>
      )}

      {/* Activity Popup */}
      {showActivity && projectId && (
        <>
          <div className="popup-overlay" onClick={closeAllPanels} />
          <div className="popup-panel">
            <ActivityFeed
              projectId={projectId}
              onItemClick={(chId, msgId) => {
                setChannelId(chId);
                setChannelType("ai_chat");
                setScrollToMessageId(msgId);
                setView("chat");
                closeAllPanels();
              }}
            />
          </div>
        </>
      )}

      {showOnboarding && (
        <OnboardingTour onComplete={() => setShowOnboarding(false)} />
      )}
    </div>
  );
}

export default App;
