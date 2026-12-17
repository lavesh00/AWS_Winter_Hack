import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/yatra-one/latin-400.css";
import "@fontsource/yatra-one/latin-ext-400.css";
import "@fontsource/yatra-one/devanagari-400.css";
import "@fontsource/kalam/latin-400.css";
import "@fontsource/kalam/devanagari-400.css";
import "@fontsource/kalam/devanagari-700.css";
import "@fontsource/mukta/latin-400.css";
import "@fontsource/mukta/latin-600.css";
import "@fontsource/mukta/latin-700.css";
import "@fontsource/mukta/devanagari-400.css";
import "@fontsource/mukta/devanagari-600.css";
import "@fontsource/mukta/devanagari-700.css";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
