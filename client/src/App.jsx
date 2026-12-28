import { useState } from "react";
import { getStoredUser, getToken, setStoredUser, setToken } from "./api";
import AuthPage from "./components/AuthPage";
import GroupsPage from "./components/GroupsPage";
import GroupDetailPage from "./components/GroupDetailPage";

export default function App() {
  const [user, setUser] = useState(() => (getToken() ? getStoredUser() : null));
  const [activeGroup, setActiveGroup] = useState(null);

  function handleLogout() {
    setToken(null);
    setStoredUser(null);
    setActiveGroup(null);
    setUser(null);
  }

  function handleUpdateUser(updatedUser) {
    setStoredUser(updatedUser);
    setUser(updatedUser);
  }

  if (!user) {
    return <AuthPage onAuthSuccess={(u) => setUser(u)} />;
  }

  if (activeGroup) {
    return (
      <GroupDetailPage
        group={activeGroup}
        currentUser={user}
        onBack={() => setActiveGroup(null)}
      />
    );
  }

  return (
    <GroupsPage
      user={user}
      onUpdateUser={handleUpdateUser}
      onSelectGroup={(group) => setActiveGroup(group)}
      onLogout={handleLogout}
    />
  );
}