import { useState, useEffect } from "react";
import { api, setAuthErrorHandler } from "./api";
import AuthPage from "./components/AuthPage";
import ProjectList from "./components/ProjectList";
import ThreadList from "./components/ThreadList";
import ChannelTabs from "./components/ChannelTabs";
import ChannelView from "./components/ChannelView";
import IntelligencePanel from "./components/IntelligencePanel";
import SearchBar from "./components/SearchBar";
import "./index.css";

function App() {
  const [loggedIn, setLoggedIn] = useState(api.isLoggedIn());
  const [user, setUser] = useState(null);
  const [projectId, setProjectId] = useState(null);
  const [threadId, setThreadId] = useState(null);
  const [channelId, setChannelId] = useState(null);
  const [channelType, setChannelType] = useState(null);
  const [scrollToMessageId, setScrollToMessageId] = useState(null);
  const [channels, setChannels] = useState([]);
  const [showIntel, setShowIntel] = useState(false);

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
    }
  }, [loggedIn]);

  const handleLogin = () => setLoggedIn(true);

  const handleLogout = () => {
    api.logout();
    setLoggedIn(false);
    setUser(null);
    setProjectId(null);
    setThreadId(null);
    setChannelId(null);
  };

  const handleSelectProject = (id) => {
    setProjectId(id);
    setThreadId(null);
    setChannelId(null);
    setChannelType(null);
    setChannels([]);
  };

  const handleSelectThread = (id) => {
    setThreadId(id);
    setChannelId(null);
    setChannelType(null);
  };

  const handleSelectChannel = (id) => {
    setChannelId(id);
    const ch = channels.find((c) => c.id === id);
    setChannelType(ch?.type || null);
  };

  const handleSearchResultClick = (resultChannelId, messageId) => {
    setChannelId(resultChannelId);
    const ch = channels.find((c) => c.id === resultChannelId);
    setChannelType(ch?.type || null);
    setScrollToMessageId(messageId);
  };

  if (!loggedIn) {
    return <AuthPage onLogin={handleLogin} />;
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1><span className="logo-accent">P</span>roject Brain</h1>
        {projectId && (
          <SearchBar
            projectId={projectId}
            onResultClick={handleSearchResultClick}
          />
        )}
        <div className="header-right">
          {projectId && (
            <button
              className={`intel-toggle-btn ${showIntel ? "active" : ""}`}
              onClick={() => setShowIntel(!showIntel)}
              title="Project Intelligence"
            >
              AI
            </button>
          )}
          {user && <span className="user-email">{user.email}</span>}
          <button className="logout-btn" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </header>
      <div className="app-body">
        <ProjectList selected={projectId} onSelect={handleSelectProject} />
        <ThreadList
          projectId={projectId}
          selected={threadId}
          onSelect={handleSelectThread}
        />
        <div className="main-column">
          {threadId && (
            <ChannelTabs
              threadId={threadId}
              selected={channelId}
              onSelect={handleSelectChannel}
              onChannelsLoaded={setChannels}
            />
          )}
          <ChannelView
            channelId={channelId}
            channelType={channelType}
            scrollToMessageId={scrollToMessageId}
            onScrollComplete={() => setScrollToMessageId(null)}
          />
        </div>
      </div>
      {showIntel && (
        <>
          <div className="intel-overlay" onClick={() => setShowIntel(false)} />
          <div className="intel-popup">
            <IntelligencePanel
              projectId={projectId}
              onCitationClick={(id) => {
                setScrollToMessageId(id);
                setShowIntel(false);
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}

export default App;
