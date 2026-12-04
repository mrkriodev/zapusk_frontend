import { Route, Routes } from "react-router-dom";
import RunnersList from "./List";
import RunnerCard from "./Runner";
import AnalystReport from "./Report";

/** /agents/runners, /agents/runners/:key, /agents/runners/knowledge_analyst/report */
export default function RunnersRoutes() {
  return (
    <Routes>
      <Route index element={<RunnersList />} />
      <Route path="knowledge_analyst/report" element={<AnalystReport />} />
      <Route path=":key" element={<RunnerCard />} />
    </Routes>
  );
}
