import { useEffect, useCallback, useState } from "react";
import { api } from "./api";
import useAuthStore from "./stores/authStore";
import useProjectStore from "./stores/projectStore";
import useUIStore from "./stores/uiStore";

import AuthPage from "./components/AuthPage";
import LandingPage from "./components/LandingPage";
import Sidebar from "./components/Sidebar";
import Dashboard from "./components/Dashboard";
import ProjectView from "./components/ProjectView";
import ChannelTabs from "./components/ChannelTabs";
import ChannelView from "./components/ChannelView";
import DocumentEditor from "./components/DocumentEditor";
import AiPopup from "./components/AiPopup";
import ProfilePage from "./components/ProfileModal";
import ProjectMembers from "./components/ProjectMembers";
import ActivityFeed from "./components/ActivityFeed";
import OnboardingTour from "./components/OnboardingTour";
import InviteAcceptPage from "./components/InviteAcceptPage";
import AdminPanel from "./components/AdminPanel";
import ThreadFullPage from "./components/ThreadFullPage";
import CommandPalette from "./components/CommandPalette";
import ThreadAISnapshot from "./components/ThreadAISnapshot";
import "./index.css";

function App() {
  const [authScreen, setAuthScreen] = useState("landing"); // "landing" | "login" | "register"

  // Push a history entry when navigating between pre-auth screens so the
  // browser back button works within the app instead of leaving to Google/GitHub.
  const goToAuthScreen = useCallback((screen) => {
    window.history.pushState({ authScreen: screen }, "");
    setAuthScreen(screen);
  }, []);

  // Handle browser back/forward
  useEffect(() => {
    const onPop = (e) => {
      const screen = e.state?.authScreen;
      if (screen) setAuthScreen(screen);
      else setAuthScreen("landing");
    };
    window.addEventListener("popstate", onPop);
    // Seed the initial history entry
    window.history.replaceState({ authScreen: "landing" }, "");
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const { user, loggedIn, inviteToken, init, login, logout, clearInvite } = useAuthStore();
  const {
    projects, projectId, projectName, projectRole,
    view, channelId, threadId, documentId, channelType, channels,
    scrollToMessageId,
    fetchProjects, selectProject, goHome, openChat, openDocument, openThread,
    backToBoard, showAdmin, setChannelId, setChannelType, setChannels,
    setScrollToMessageId, resumeChat, reset,
  } = useProjectStore();
  const {
    sidebarCollapsed, showAI, showProfile, showMembers, showActivity,
    showOnboarding, theme,
    toggleSidebar, setShowAI, setShowProfile, setShowMembers, setShowActivity,
    setShowOnboarding, toggleTheme, closeAllPanels, initTheme,
  } = useUIStore();

  // Initialize on mount
  useEffect(() => {
    init();
    initTheme();
  }, []);

  // Fetch projects when logged in
  useEffect(() => {
    if (loggedIn) fetchProjects();
  }, [loggedIn]);

  // Resume chat event listener
  useEffect(() => {
    const handler = (e) => {
      if (e.detail?.channelId) resumeChat(e.detail);
    };
    window.addEventListener("resume-chat", handler);
    return () => window.removeEventListener("resume-chat", handler);
  }, []);

  // Keyboard shortcuts
  const handleKeyDown = useCallback((e) => {
    if (e.key === "Escape") closeAllPanels();
  }, []);

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // Logout handler that also resets project state
  const handleLogout = () => {
    logout();
    reset();
    goToAuthScreen("landing");
  };

  // Invite flow
  if (inviteToken) {
    return (
      <InviteAcceptPage
        token={inviteToken}
        isLoggedIn={loggedIn}
        onLogin={() => {
          window.history.replaceState({}, "", `${window.location.pathname}?invite=${inviteToken}`);
        }}
        onAccepted={(acceptedProjectId) => {
          clearInvite();
          if (acceptedProjectId && loggedIn) {
            api.listProjects().then((p) => {
              useProjectStore.getState().setProjects(p);
              const proj = p.find((x) => x.id === acceptedProjectId);
              if (proj) selectProject(proj.id, proj.name, proj.role);
            });
          }
        }}
      />
    );
  }

  if (!loggedIn) {
    if (authScreen === "landing") {
      return (
        <LandingPage
          onLogin={() => goToAuthScreen("login")}
          onRegister={() => goToAuthScreen("register")}
        />
      );
    }
    return (
      <AuthPage
        initialMode={authScreen}
        onLogin={login}
        onBack={() => goToAuthScreen("landing")}
      />
    );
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
    <div className={`app-layout ${sidebarCollapsed ? "sb-is-collapsed" : ""}`}>
      <Sidebar
        user={user}
        projects={projects}
        projectId={projectId}
        onSelectProject={selectProject}
        onHome={goHome}
        onLogout={handleLogout}
        onDeleteProject={useProjectStore.getState().deleteProject}
        onCreateProject={useProjectStore.getState().createProject}
        theme={theme}
        onThemeToggle={toggleTheme}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebar}
        onShowProfile={() => setShowProfile(true)}
        onShowAdmin={() => { showAdmin(); closeAllPanels(); }}
      />

      <div className="main-content">
        {view === "dashboard" && (
          <Dashboard
            user={user}
            projects={projects}
            onSelectProject={selectProject}
            onCreateProject={useProjectStore.getState().createProject}
          />
        )}

        {view === "project" && projectId && (
          <ProjectView
            projectId={projectId}
            projectName={projectName}
            projectRole={projectRole}
            currentUserId={user?.id}
            onOpenChat={openChat}
            onOpenDocument={openDocument}
            onShowMembers={() => setShowMembers(true)}
            onShowActivity={() => setShowActivity(true)}
            onShowAI={() => setShowAI(true)}
          />
        )}

        {view === "chat" && channelId && (
          <div className="chat-view">
            <div className="chat-view-header">
              <button className="back-btn" onClick={backToBoard}>
                &larr; Back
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
            {threadId && (
              <ThreadAISnapshot threadId={threadId} />
            )}
            <ChannelView
              channelId={channelId}
              channelType={channelType}
              projectRole={projectRole}
              scrollToMessageId={scrollToMessageId}
              onScrollComplete={() => setScrollToMessageId(null)}
            />
          </div>
        )}

        {view === "thread" && threadId && projectId && (
          <ThreadFullPage
            threadId={threadId}
            projectId={projectId}
            projectName={projectName}
            projectRole={projectRole}
            currentUserId={user?.id}
          />
        )}

        {view === "document" && documentId && (
          <DocumentEditor documentId={documentId} projectRole={projectRole} currentUserId={user?.id} onBack={backToBoard} />
        )}

        {view === "admin" && (
          <AdminPanel onBack={goHome} />
        )}
      </div>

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

      {showMembers && projectId && (
        <>
          <div className="popup-overlay" onClick={closeAllPanels} />
          <div className="popup-panel">
            <ProjectMembers projectId={projectId} userRole={projectRole} currentUserId={user?.id} />
          </div>
        </>
      )}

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
                useProjectStore.setState({ view: "chat" });
                closeAllPanels();
              }}
            />
          </div>
        </>
      )}

      {showOnboarding && (
        <OnboardingTour onComplete={() => setShowOnboarding(false)} />
      )}

      <CommandPalette />
    </div>
  );
}

export default App;
