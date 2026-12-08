import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { RefreshProvider } from "./lib/refresh";
import { ThemeProvider } from "./lib/theme";
import PrediksiPage from "./pages/PrediksiPage";
import SistemPage from "./pages/SistemPage";
import TidakDitemukan from "./pages/TidakDitemukan";

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <RefreshProvider>
          <Layout>
            <Routes>
              <Route path="/" element={<PrediksiPage />} />
              <Route path="/sistem" element={<SistemPage />} />
              <Route path="/evaluasi" element={<Navigate to="/sistem" replace />} />
              <Route path="*" element={<TidakDitemukan />} />
            </Routes>
          </Layout>
        </RefreshProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
