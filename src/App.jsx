
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import PublicMembership from "./pages/PublicMembership.jsx";
import ActiveMembershipAdmin from "./pages/ActiveMembershipAdmin.jsx";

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
          path="/active-membership-admin"
          element={<ActiveMembershipAdmin />}
        />

      </Routes>
    </BrowserRouter>
  );
}

export default App;
