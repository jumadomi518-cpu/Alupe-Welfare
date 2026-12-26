
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import PublicMembership from "./pages/PublicMembership.jsx";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={<PublicMembership />}
        />

        <Route
          path="/active-membership"
          element={<PublicMembership />}
        />

        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
