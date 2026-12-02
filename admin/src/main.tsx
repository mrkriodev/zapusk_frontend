import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "../../src/theme/theme";
import App from "./App";
import { installPreloadRecovery } from "../../src/utils/preloadRecovery";

installPreloadRecovery();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
