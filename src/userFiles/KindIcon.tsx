import { Box, FileText, Grid3x3, ImageIcon, Table2 } from "lucide-react";
import type { UserFile } from "../types/apiTypes/UserFilesTypes";
import { CAE_FILES, isIges, isScanImage, KOMPAS_MODELS, PARASOLID_FILES } from "./formats";

/** Значок формата файла */
export function KindIcon({ file }: { file: UserFile }) {
  const cls = "h-5 w-5";
  // IGES и NX бывают и моделью, и плоским чертежом: что внутри, сервер узнаёт при чтении
  if (file.kind === "drawing" && (isIges(file.ext) || file.ext === ".prt")) return <FileText aria-hidden="true" className={cls} strokeWidth={1.6} />;
  if (file.kind === "model3d" || [".step", ".stp", ".stl", ".3mf", ".obj", ".igs", ".iges", ...KOMPAS_MODELS, ...PARASOLID_FILES, ".prt", ".sldprt", ".sldasm", ".ipt", ".iam"].includes(file.ext)) return <Box aria-hidden="true" className={cls} strokeWidth={1.6} />;
  if (file.kind === "mesh" || (CAE_FILES as readonly string[]).includes(file.ext)) return <Grid3x3 aria-hidden="true" className={cls} strokeWidth={1.6} data-kind-mesh />;
  if (file.kind === "table" || [".xlsx", ".csv"].includes(file.ext)) return <Table2 aria-hidden="true" className={cls} strokeWidth={1.6} />;
  if (file.kind === "image" || isScanImage(file.ext)) return <ImageIcon aria-hidden="true" className={cls} strokeWidth={1.6} />;
  return <FileText aria-hidden="true" className={cls} strokeWidth={1.6} />;
}
