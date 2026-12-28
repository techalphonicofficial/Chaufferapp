import { create } from 'zustand';
import { apiClient, ApiError, ENDPOINTS } from '../api';
import {
  describeFileError,
  uploadFile,
  useDocumentsStore,
} from './useDocumentsStore';
import { JOB_TABS, useJobsStore } from './useJobsStore';
import type {
  ActionResult,
  Job,
  JobCounts,
  JobTab,
  TeamMember,
  TeamMemberDetail,
  TeamMemberInput,
  UploadInput,
} from './types';

/** How busy someone is: jobs and minutes. */
export type BusyLoad = { jobs: number; minutes: number };

/** A job too close to the one being given (team-choices busy[]). */
export type BusyJob = {
  jobId: string;
  bookingNumber: string;
  pickupAt: string;
  status: string;
};

export type ChoiceBlockerCode =
  | 'not_approved'
  | 'paused'
  | 'must_sign'
  | 'no_car'
  | 'car_not_approved';

/** A team member in "Who is free?" (GET /v1/driver/jobs/{id}/team-choices). */
export type TeamChoice = {
  id: string;
  name: string;
  phone: string | null;
  /** Has this job now. */
  current: boolean;
  /** false = greyed: the hand-off would be refused (see blockers). */
  canTake: boolean;
  free: boolean;
  onDuty: boolean;
  blockers: { code: ChoiceBlockerCode | string; message: string }[];
  warnings: { code: string; message: string }[];
  busy: BusyJob[];
  car: {
    id: string;
    label: string;
    vehicleType: string;
    rightType: boolean;
    fits: boolean;
  } | null;
  sameDay: BusyLoad;
  next7Days: BusyLoad;
};

export type TeamChoices = {
  job: {
    id: string;
    bookingNumber: string;
    pickupAt: string;
    endsAt: string;
    day: string;
    vehicleType: string;
    passengers: number;
    suitcases: number;
    canHandOff: boolean;
    withMe: boolean;
  };
  /** The Lead: free or busy then, to drive it themselves. */
  me: {
    free: boolean;
    busy: BusyJob[];
    sameDay: BusyLoad;
    next7Days: BusyLoad;
  };
  /** Free with no warnings: highlight it. */
  recommendedId: string | null;
  /** Best choice first. */
  data: TeamChoice[];
};

export type TeamChoicesResult = { ok: true; choices: TeamChoices } | Failure;

/** A job in the team schedule (GET /v1/driver/team/schedule). */
export type ScheduleJob = {
  id: string;
  bookingNumber: string;
  leg: number;
  status: string;
  pickupAt: string;
  endsAt: string;
  from: string;
  to: string | null;
  vehicleType: string;
  passengers: number;
  /** job = GET /v1/driver/jobs/{id}; team_job = GET /v1/driver/team/jobs/{id}. */
  open: 'job' | 'team_job' | null;
};

/** One person's row in the team schedule (the Lead first, isMe). */
export type SchedulePerson = {
  id: string;
  name: string;
  isMe: boolean;
  onDuty: boolean;
  /** false = greyed: switched off, not approved or no approved car. */
  canTakeJobs: boolean;
  teamStatus: 'active' | 'paused';
  car: { id: string; label: string } | null;
  totals: BusyLoad;
  jobs: ScheduleJob[];
};

export type TeamSchedule = {
  from: string;
  to: string;
  timezone: string;
  data: SchedulePerson[];
};

export type TeamScheduleResult = { ok: true; schedule: TeamSchedule } | Failure;

type TeamJobList = {
  items: Job[];
  nextCursor: string | null;
  isLoading: boolean;
  isLoaded: boolean;
  error: string | null;
};

type TeamJobsPage = {
  data: Job[];
  nextCursor: string | null;
  counts: JobCounts;
};

type Failure = Extract<ActionResult, { ok: false }>;

/** A hand-off the API warned about: show them, then "Give anyway". */
export type HandOffResult = { ok: true } | (Failure & { warnings: string[] });

export type AddMemberResult = { ok: true; member: TeamMemberDetail } | Failure;

export type TeamJobResult =
  | { ok: true; job: Job }
  | (Failure & { notFound: boolean });

const EMPTY_LIST: TeamJobList = {
  items: [],
  nextCursor: null,
  isLoading: false,
  isLoaded: false,
  error: null,
};

const emptyLists = (): Record<JobTab, TeamJobList> => ({
  new: { ...EMPTY_LIST },
  today: { ...EMPTY_LIST },
  upcoming: { ...EMPTY_LIST },
  past: { ...EMPTY_LIST },
});

const EMPTY_COUNTS: JobCounts = { new: 0, today: 0, upcoming: 0 };

/** Text for a team error, from its API code. */
export const describeTeamError = (
  code: string | null | undefined,
  message: string,
): string => {
  switch (code) {
    case 'phone_invalid':
      return 'This phone number is not valid. Please check it.';
    case 'phone_taken':
      return 'Already a chauffeur. Ask the office to move them to your team.';
    case 'already_in_team':
      return 'This chauffeur is already in your team.';
    case 'phone_is_yours':
      return 'This is your own phone number.';
    case 'team_full':
      return 'Your team is full. Please call the office.';
    case 'member_signed_in':
      return "The phone can't change after they signed in.";
    case 'vehicle_not_usable':
      return 'This car cannot be used: the office rejected it or switched it off.';
    case 'member_on_trip':
      return 'They are driving a trip now. Please try again after it.';
    case 'delete_requested':
      return 'Cancel the delete request before switching them on.';
    case 'member_not_available':
      return 'This team member cannot take jobs right now.';
    case 'member_must_sign':
      return 'They must sign the agreement on their phone first.';
    case 'member_no_car':
      return 'Give them a car first.';
    case 'vehicle_not_approved':
      return 'Their car is not approved by the office yet.';
    case 'trip_status_changed':
      return 'This job changed. It has been reloaded.';
    case 'not_a_lead':
      return 'Only a Lead Chauffeur can do this.';
    case 'not_found':
      return 'Not found. It may have been removed.';
    case 'invalid_days':
      return 'Please choose a shorter period (1 to 7 days).';
    case 'document_approved':
      return 'An approved document cannot be removed.';
    default:
      return message;
  }
};

const failure = (err: unknown, fallback: string): Failure => {
  if (err instanceof ApiError) {
    return {
      ok: false,
      code: err.code ?? null,
      message: describeTeamError(err.code, err.message || fallback),
      details: err.details,
    };
  }
  return {
    ok: false,
    code: null,
    message: err instanceof Error && err.message ? err.message : fallback,
    details: null,
  };
};

const isNotFound = (err: unknown) =>
  err instanceof ApiError && err.status === 404;

/** `details.warnings` of a 409 assignment_warnings, as sentences. */
const warningsOf = (details: Record<string, unknown> | null): string[] => {
  const list = details?.warnings;
  if (!Array.isArray(list)) {
    return [];
  }
  return list
    .map(item =>
      typeof item === 'string'
        ? item
        : item && typeof item === 'object' && 'message' in item
        ? String((item as { message: unknown }).message ?? '')
        : '',
    )
    .filter(Boolean);
};

type TeamStoreState = {
  members: TeamMember[];
  membersLoaded: boolean;
  isLoadingMembers: boolean;
  membersError: string | null;
  /** Latest full copy of every member opened, by id. */
  details: Record<string, TeamMemberDetail>;

  jobLists: Record<JobTab, TeamJobList>;
  jobCounts: JobCounts;
  /** Latest copy of every team job listed or opened, by id. */
  jobs: Record<string, Job>;

  fetchMembers: () => Promise<void>;
  /** not_found = the member is gone (code not_found). */
  fetchMember: (id: string) => Promise<ActionResult>;
  addMember: (input: TeamMemberInput) => Promise<AddMemberResult>;
  editMember: (
    id: string,
    input: Partial<TeamMemberInput>,
  ) => Promise<ActionResult>;
  uploadMemberDocument: (
    id: string,
    input: UploadInput,
  ) => Promise<ActionResult>;
  removeMemberDocument: (id: string, docId: string) => Promise<ActionResult>;
  /** null = take the car back. */
  giveCar: (id: string, carId: string | null) => Promise<ActionResult>;
  setPaused: (id: string, paused: boolean) => Promise<ActionResult>;
  requestDelete: (id: string, reason: string) => Promise<ActionResult>;
  cancelDelete: (id: string) => Promise<ActionResult>;

  fetchTeamJobs: (tab: JobTab, more?: boolean) => Promise<void>;
  refreshTeamJobs: () => Promise<void>;
  /** After a chauffeur.team_* push: members + the opened job tabs (counts). */
  refreshTeam: () => Promise<void>;
  fetchTeamJob: (id: string) => Promise<TeamJobResult>;
  /** force = "Give anyway" after the warnings. */
  handOff: (
    jobId: string,
    memberId: string,
    force?: boolean,
  ) => Promise<HandOffResult>;
  takeBack: (jobId: string, reason?: string) => Promise<ActionResult>;
  /** "Who is free?" before a hand-off. */
  fetchTeamChoices: (jobId: string) => Promise<TeamChoicesResult>;
  /** from = business day YYYY-MM-DD, days = 1..7. */
  fetchSchedule: (from: string, days?: number) => Promise<TeamScheduleResult>;

  reset: () => void;
};

export const useTeamStore = create<TeamStoreState>((set, get) => {
  /** Puts a member's new copy in the list and the details. */
  const rememberMember = (member: TeamMemberDetail) =>
    set(state => {
      const exists = state.members.some(item => item.id === member.id);
      return {
        details: { ...state.details, [member.id]: member },
        members: exists
          ? state.members.map(item => (item.id === member.id ? member : item))
          : [...state.members, member],
      };
    });

  const forgetMember = (id: string) =>
    set(state => {
      const details = { ...state.details };
      delete details[id];
      return {
        details,
        members: state.members.filter(item => item.id !== id),
      };
    });

  /** PUT/POST/PATCH/DELETE on a member that answers with the member. */
  const memberAction = async (
    id: string,
    request: () => Promise<{ data: TeamMemberDetail }>,
    fallback: string,
  ): Promise<ActionResult> => {
    try {
      const response = await request();
      rememberMember(response.data);
      return { ok: true };
    } catch (err: unknown) {
      if (isNotFound(err)) {
        forgetMember(id);
      }
      return failure(err, fallback);
    }
  };

  const patchList = (tab: JobTab, patch: Partial<TeamJobList>) =>
    set(state => ({
      jobLists: {
        ...state.jobLists,
        [tab]: { ...state.jobLists[tab], ...patch },
      },
    }));

  const forgetJob = (id: string) =>
    set(state => {
      const jobs = { ...state.jobs };
      delete jobs[id];
      const jobLists = { ...state.jobLists };
      JOB_TABS.forEach(tab => {
        jobLists[tab] = {
          ...jobLists[tab],
          items: jobLists[tab].items.filter(item => item.id !== id),
        };
      });
      return { jobs, jobLists };
    });

  const rememberJob = (job: Job) =>
    set(state => {
      const jobLists = { ...state.jobLists };
      JOB_TABS.forEach(tab => {
        jobLists[tab] = {
          ...jobLists[tab],
          items: jobLists[tab].items.map(item =>
            item.id === job.id ? job : item,
          ),
        };
      });
      return { jobs: { ...state.jobs, [job.id]: job }, jobLists };
    });

  return {
    members: [],
    membersLoaded: false,
    isLoadingMembers: false,
    membersError: null,
    details: {},

    jobLists: emptyLists(),
    jobCounts: { ...EMPTY_COUNTS },
    jobs: {},

    fetchMembers: async () => {
      set({ isLoadingMembers: true, membersError: null });
      try {
        const response = await apiClient.get<{ data: TeamMember[] }>(
          ENDPOINTS.TEAM.LIST,
        );
        set({
          members: response.data,
          membersLoaded: true,
          isLoadingMembers: false,
        });
      } catch (err: unknown) {
        set({
          isLoadingMembers: false,
          membersLoaded: true,
          membersError: failure(err, 'Could not load your team.').message,
        });
      }
    },

    fetchMember: async id => {
      try {
        const response = await apiClient.get<{ data: TeamMemberDetail }>(
          ENDPOINTS.TEAM.member(id),
        );
        rememberMember(response.data);
        return { ok: true };
      } catch (err: unknown) {
        if (isNotFound(err)) {
          forgetMember(id);
        }
        return failure(err, 'Could not load this team member.');
      }
    },

    addMember: async input => {
      try {
        const response = await apiClient.post<{ data: TeamMemberDetail }>(
          ENDPOINTS.TEAM.LIST,
          {
            name: input.name.trim(),
            phone: input.phone.trim(),
            email: input.email?.trim() || undefined,
          },
        );
        rememberMember(response.data);
        return { ok: true, member: response.data };
      } catch (err: unknown) {
        return failure(err, 'Could not add the chauffeur.');
      }
    },

    editMember: (id, input) =>
      memberAction(
        id,
        () =>
          apiClient.patch<{ data: TeamMemberDetail }>(
            ENDPOINTS.TEAM.member(id),
            input,
          ),
        'Could not save the changes.',
      ),

    uploadMemberDocument: async (id, input) => {
      try {
        await uploadFile(ENDPOINTS.TEAM.memberDocuments(id), input);
        await get().fetchMember(id);
        return { ok: true };
      } catch (err: unknown) {
        return {
          ...failure(err, 'Could not upload the document.'),
          message: describeFileError(
            err,
            'Could not upload the document.',
            input.photoOnly,
          ),
        };
      }
    },

    removeMemberDocument: async (id, docId) => {
      try {
        await apiClient.delete<void>(ENDPOINTS.TEAM.memberDocument(id, docId));
        await get().fetchMember(id);
        return { ok: true };
      } catch (err: unknown) {
        return failure(err, 'Could not remove the document.');
      }
    },

    giveCar: async (id, carId) => {
      const result = await memberAction(
        id,
        () =>
          apiClient.put<{ data: TeamMemberDetail }>(
            ENDPOINTS.TEAM.memberCar(id),
            { carId },
          ),
        carId ? 'Could not give the car.' : 'Could not take the car back.',
      );
      if (result.ok) {
        // A car is driven by one member: others may have lost theirs.
        useDocumentsStore.getState().fetchCars();
        get().fetchMembers();
      }
      return result;
    },

    setPaused: (id, paused) =>
      memberAction(
        id,
        () =>
          apiClient.put<{ data: TeamMemberDetail }>(
            ENDPOINTS.TEAM.memberPaused(id),
            { paused },
          ),
        paused ? 'Could not switch them off.' : 'Could not switch them on.',
      ),

    requestDelete: (id, reason) =>
      memberAction(
        id,
        () =>
          apiClient.post<{ data: TeamMemberDetail }>(
            ENDPOINTS.TEAM.memberDeleteRequest(id),
            { reason: reason.trim() },
          ),
        'Could not send the request.',
      ),

    cancelDelete: id =>
      memberAction(
        id,
        () =>
          apiClient.delete<{ data: TeamMemberDetail }>(
            ENDPOINTS.TEAM.memberDeleteRequest(id),
          ),
        'Could not cancel the request.',
      ),

    fetchTeamJobs: async (tab, more = false) => {
      const list = get().jobLists[tab];
      if (list.isLoading || (more && !list.nextCursor)) {
        return;
      }
      patchList(tab, { isLoading: true, error: null });
      try {
        const page = await apiClient.get<TeamJobsPage>(ENDPOINTS.TEAM.JOBS, {
          params: {
            tab,
            limit: 20,
            cursor: more ? list.nextCursor : undefined,
          },
        });
        const items = more
          ? [...get().jobLists[tab].items, ...page.data]
          : page.data;
        const jobs = { ...get().jobs };
        page.data.forEach(job => {
          jobs[job.id] = job;
        });
        set(state => ({
          jobs,
          jobCounts: page.counts ?? state.jobCounts,
          jobLists: {
            ...state.jobLists,
            [tab]: {
              items,
              nextCursor: page.nextCursor,
              isLoading: false,
              isLoaded: true,
              error: null,
            },
          },
        }));
      } catch (err: unknown) {
        patchList(tab, {
          isLoading: false,
          isLoaded: true,
          error: failure(err, "Could not load your team's jobs.").message,
        });
      }
    },

    refreshTeamJobs: async () => {
      const { jobLists } = get();
      const opened = JOB_TABS.filter(tab => jobLists[tab].isLoaded);
      const tabs = opened.length ? opened : (['new'] as JobTab[]);
      await Promise.all(tabs.map(tab => get().fetchTeamJobs(tab)));
    },

    refreshTeam: async () => {
      await Promise.all([get().fetchMembers(), get().refreshTeamJobs()]);
    },

    fetchTeamJob: async id => {
      try {
        const response = await apiClient.get<{ data: Job }>(
          ENDPOINTS.TEAM.job(id),
        );
        rememberJob(response.data);
        return { ok: true, job: response.data };
      } catch (err: unknown) {
        const notFound = isNotFound(err);
        if (notFound) {
          forgetJob(id);
        }
        return { ...failure(err, 'Could not load the job.'), notFound };
      }
    },

    handOff: async (jobId, memberId, force = false) => {
      try {
        await apiClient.post<{ data: Job }>(ENDPOINTS.JOBS.handOff(jobId), {
          memberId,
          force,
        });
        useJobsStore.getState().forget(jobId);
        useJobsStore.getState().refreshAll();
        get().refreshTeamJobs();
        return { ok: true };
      } catch (err: unknown) {
        const result = failure(err, 'Could not give the job.');
        if (result.code === 'trip_status_changed') {
          useJobsStore.getState().refreshAll();
          get().refreshTeamJobs();
        }
        if (result.code === 'assignment_warnings') {
          return {
            ...result,
            message: 'Please check before giving the job.',
            warnings: warningsOf(result.details),
          };
        }
        return { ...result, warnings: [] };
      }
    },

    takeBack: async (jobId, reason) => {
      try {
        const response = await apiClient.post<{ data: Job }>(
          ENDPOINTS.JOBS.takeBack(jobId),
          { reason: reason?.trim() || undefined },
        );
        forgetJob(jobId);
        useJobsStore.setState(state => ({
          jobs: { ...state.jobs, [jobId]: response.data },
        }));
        useJobsStore.getState().refreshAll();
        get().refreshTeamJobs();
        return { ok: true };
      } catch (err: unknown) {
        const result = failure(err, 'Could not take the job back.');
        if (result.code === 'trip_status_changed') {
          get().fetchTeamJob(jobId);
          return {
            ...result,
            message:
              "The member has already started. It can't be taken back now.",
          };
        }
        if (isNotFound(err)) {
          forgetJob(jobId);
        }
        return result;
      }
    },

    fetchTeamChoices: async jobId => {
      try {
        const response = await apiClient.get<TeamChoices>(
          ENDPOINTS.JOBS.teamChoices(jobId),
        );
        return { ok: true, choices: response };
      } catch (err: unknown) {
        return failure(err, 'Could not load your team.');
      }
    },

    fetchSchedule: async (from, days = 1) => {
      try {
        const response = await apiClient.get<TeamSchedule>(
          ENDPOINTS.TEAM.SCHEDULE,
          { params: { from, days } },
        );
        return { ok: true, schedule: response };
      } catch (err: unknown) {
        return failure(err, 'Could not load the schedule.');
      }
    },

    reset: () =>
      set({
        members: [],
        membersLoaded: false,
        isLoadingMembers: false,
        membersError: null,
        details: {},
        jobLists: emptyLists(),
        jobCounts: { ...EMPTY_COUNTS },
        jobs: {},
      }),
  };
});
