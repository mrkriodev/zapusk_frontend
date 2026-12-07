import { useGetCapabilitiesQuery } from "../api/repository/FemApi";
import { USER_FILES_ENABLED } from "../userFiles/formats";

/** T184: скрепка в чатах — только если сборка с флагом и сервер умеет файлы из чатов.
 *  GET /capabilities публичная (видна и гостю) и уже загружается Лабораторией — RTK отдаёт её из кэша.
 *  Старый сервер не отдаёт features — скрепки нет; пока ответа нет — тоже нет. */
export function useChatAttachSupported(): boolean {
  const caps = useGetCapabilitiesQuery(undefined, { skip: !USER_FILES_ENABLED });
  return USER_FILES_ENABLED && caps.data?.features?.chat_attach === true;
}
