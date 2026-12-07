import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { BacktestJobProvider } from "./context/BacktestJobContext.jsx";
import { AuthProvider, useAuth } from "./context/AuthContext.jsx";
import Login from "./components/Login.jsx";
import "./index.css";

// Nothing but the login page until someone is signed in, so no other API call runs without a token. Keyed by the
// user so a different login starts from a clean app state.
function AuthGate() {
  const { session } = useAuth();
  if (!session) return <Login />;
  return (
    <BacktestJobProvider key={session.username}>
      <App />
    </BacktestJobProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  </React.StrictMode>
);
