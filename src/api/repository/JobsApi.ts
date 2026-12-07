import type { Job } from "../../types/apiTypes/JobTypes";
import { baseApi } from "../baseApi";
import { getLang } from "../../i18n/i18n";

export const JobsApi = baseApi.injectEndpoints({
    endpoints: (builder) => ({
        getJobById: builder.query<Job, string>({
            query: (jobId) => ({
                url: `/jobs/${jobId}`,
                // T191: отчёт CAD в результате задачи — на языке ?lang
                params: { lang: getLang() },
            }),
            providesTags: (_result, _error, jobId) => [{type: "Jobs", id: jobId}]
        })
    })
})

export const { useGetJobByIdQuery } = JobsApi