import { Route, Routes } from "react-router-dom";
import RunnersList from "./List";
import RunnerCard from "./Runner";
import AnalystReport from "./Report";

/** /agents/runners, /agents/runners/:key, /agents/runners/knowledge_analyst/report; report — /knowledge/report (тот же чанк) */
export default function RunnersRoutes({ report }: { report?: boolean }) {
  if (report) return <AnalystReport from="knowledge" />;
  return (
    <Routes>
      <Route index element={<RunnersList />} />
      <Route path="knowledge_analyst/report" element={<AnalystReport />} />
      <Route path=":key" element={<RunnerCard />} />
    </Routes>
  );
}
