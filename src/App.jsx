import { Outlet, Route, Routes } from "react-router-dom";

import AuthLogin from "./components/auth/AuthLogin.jsx";
import AuthRegister from "./components/auth/AuthRegister.jsx";
import ProtectedRoute from "./components/auth/ProtectedRoute.jsx";
import PublicRoute from "./components/auth/PublicRoute.jsx";
import { Header } from "./components/layout/Header.jsx";
import AccountPage from "./pages/AccountPage.jsx";
import DatasetListPage from "./pages/DatasetListPage.jsx";
import DatasetAnalysisPage from "./pages/DatasetAnalysisPage.jsx";
import AboutPage from "./pages/AboutPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";

import "./App.css";

// Shell for the ordinary pages: the header with the page below it. The analysis
// page fills the whole window, so it places its own header.
function PageLayout() {
  return (
    <div className="page">
      <Header />
      <Outlet />
    </div>
  );
}

/*
 * Root component. BrowserRouter itself is set up in main.jsx.
 *
 *   /login, /register      -> PublicRoute    (logged-in users go to /)
 *   /                      -> DatasetListPage      } ProtectedRoute
 *   /datasets/:datasetId   -> DatasetAnalysisPage  } (logged-out users
 *   /account               -> AccountPage          }  go to /login)
 *   /about                 -> AboutPage            }
 *   *                      -> NotFoundPage         }
 */
export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicRoute>
            <AuthLogin />
          </PublicRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicRoute>
            <AuthRegister />
          </PublicRoute>
        }
      />

      <Route
        element={
          <ProtectedRoute>
            <Outlet />
          </ProtectedRoute>
        }
      >
        <Route path="/datasets/:datasetId" element={<DatasetAnalysisPage />} />

        <Route element={<PageLayout />}>
          <Route path="/" element={<DatasetListPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
