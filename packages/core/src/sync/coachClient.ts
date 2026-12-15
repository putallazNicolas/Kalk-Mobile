import type {
  AcceptInviteResponse,
  AssignmentDetailResponse,
  AssignmentsResponse,
  AssignProgramRequest,
  AssignProgramResponse,
  CoachInvitesResponse,
  CoachStudentExercisesResponse,
  CoachStudentProgressResponse,
  CoachStudentRecordsResponse,
  CoachStudentRoutinesResponse,
  CoachStudentsResponse,
  CoachWorkoutDetailResponse,
  CoachWorkoutsResponse,
  CommentResponse,
  MarkWorkoutSeenResponse,
  CreateInviteResponse,
  ID,
  InvitePreview,
  ISODateString,
  LinksResponse,
  ProfileRead,
  ProfileUpdate,
  UpdateAssignmentRequest,
  UpdateAssignmentResponse,
} from '../contracts';
import type { SyncTransport } from './engine';

/**
 * Why a coach call failed. "offline": no connection (or the server is down). "unauthorized": no
 * session or the token was refused after a refresh. "invalid": 400. "version_conflict": 409, with
 * the server's `current` when it sent one. "error": anything else.
 */
export type CoachFailure =
  | 'offline'
  | 'unauthorized'
  | 'not_found'
  | 'rate_limited'
  | 'invalid'
  | 'version_conflict'
  | 'error';

export type CoachResult<T> =
  { ok: true; value: T } | { ok: false; reason: CoachFailure; current?: unknown };

/** Where the access token comes from: `SyncEngine.getAccessToken` (same session, same refresh). */
export type CoachTokenSource = (forceRefresh?: boolean) => Promise<string | null>;

export interface WorkoutsPageOptions {
  cursor?: string;
  limit?: number;
}

export interface CoachClient {
  // Profile
  getProfile(): Promise<CoachResult<ProfileRead>>;
  setProfile(displayName: string): Promise<CoachResult<ProfileUpdate>>;
  // Invites (coach side)
  createInvite(label?: string): Promise<CoachResult<CreateInviteResponse>>;
  listInvites(): Promise<CoachResult<CoachInvitesResponse>>;
  renewInvite(inviteId: ID): Promise<CoachResult<CreateInviteResponse>>;
  cancelInvite(inviteId: ID): Promise<CoachResult<void>>;
  // Invites (student side)
  previewInvite(code: string): Promise<CoachResult<InvitePreview>>;
  acceptInvite(code: string): Promise<CoachResult<AcceptInviteResponse>>;
  rejectInvite(code: string): Promise<CoachResult<void>>;
  // Links
  listLinks(): Promise<CoachResult<LinksResponse>>;
  cutLink(linkId: ID): Promise<CoachResult<void>>;
  // Assignments
  assign(request: AssignProgramRequest): Promise<CoachResult<AssignProgramResponse>>;
  listAssignments(studentId: ID): Promise<CoachResult<AssignmentsResponse>>;
  getAssignment(assignmentId: ID): Promise<CoachResult<AssignmentDetailResponse>>;
  updateAssignment(
    assignmentId: ID,
    request: UpdateAssignmentRequest,
  ): Promise<CoachResult<UpdateAssignmentResponse>>;
  deleteAssignment(assignmentId: ID): Promise<CoachResult<void>>;
  // Follow-up
  students(since?: ISODateString): Promise<CoachResult<CoachStudentsResponse>>;
  workouts(studentId: ID, page?: WorkoutsPageOptions): Promise<CoachResult<CoachWorkoutsResponse>>;
  workout(studentId: ID, workoutId: ID): Promise<CoachResult<CoachWorkoutDetailResponse>>;
  routines(studentId: ID): Promise<CoachResult<CoachStudentRoutinesResponse>>;
  exercises(studentId: ID): Promise<CoachResult<CoachStudentExercisesResponse>>;
  records(studentId: ID): Promise<CoachResult<CoachStudentRecordsResponse>>;
  progress(studentId: ID, exerciseId: ID): Promise<CoachResult<CoachStudentProgressResponse>>;
  /** Panel W2: the coach opened a workout of this student (only moves forward on the server). */
  markWorkoutSeen(
    studentId: ID,
    workoutStartedAt: ISODateString,
  ): Promise<CoachResult<MarkWorkoutSeenResponse>>;
  // Comments
  createComment(workoutId: ID, text: string): Promise<CoachResult<CommentResponse>>;
  editComment(commentId: ID, text: string): Promise<CoachResult<CommentResponse>>;
  deleteComment(commentId: ID): Promise<CoachResult<void>>;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const FAILURE_BY_STATUS: Record<number, CoachFailure> = {
  400: 'invalid',
  404: 'not_found',
  409: 'version_conflict',
  429: 'rate_limited',
};

const enc = encodeURIComponent;

/**
 * Typed client of the /coach, /invites, /links and /me/profile endpoints (docs/V3-PLAN.md §3) over
 * the same transport as the sync engine. Never throws: every call resolves with a CoachResult. A
 * 401 refreshes the token once (`getAccessToken(true)`) and retries.
 */
export function createCoachClient(
  transport: SyncTransport,
  getAccessToken: CoachTokenSource,
): CoachClient {
  const base = transport.baseUrl.replace(/\/+$/, '');

  async function send(method: Method, path: string, body: unknown, token: string) {
    const headers: Record<string, string> = {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
    };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await transport.fetch(`${base}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    let json: unknown = null;
    if (res.status !== 204) {
      try {
        json = await res.json();
      } catch {
        // Empty or non-JSON body: the status says what happened.
      }
    }
    return { status: res.status, json };
  }

  async function call<T>(method: Method, path: string, body?: unknown): Promise<CoachResult<T>> {
    try {
      let token = await getAccessToken();
      if (token === null) return { ok: false, reason: 'unauthorized' };
      let res = await send(method, path, body, token);
      if (res.status === 401) {
        token = await getAccessToken(true);
        if (token === null) return { ok: false, reason: 'unauthorized' };
        res = await send(method, path, body, token);
        if (res.status === 401) return { ok: false, reason: 'unauthorized' };
      }
      if (res.status >= 200 && res.status < 300) return { ok: true, value: res.json as T };
      if (res.status >= 500) return { ok: false, reason: 'offline' };
      const reason = FAILURE_BY_STATUS[res.status] ?? 'error';
      const current =
        typeof res.json === 'object' && res.json !== null && 'current' in res.json
          ? (res.json as { current: unknown }).current
          : undefined;
      return current === undefined ? { ok: false, reason } : { ok: false, reason, current };
    } catch {
      // fetch (or the token refresh) rejected: no connection.
      return { ok: false, reason: 'offline' };
    }
  }

  const student = (id: ID) => `/coach/students/${enc(id)}`;

  return {
    getProfile: () => call('GET', '/me/profile'),
    setProfile: (displayName) => call('PUT', '/me/profile', { displayName }),

    createInvite: (label) => call('POST', '/coach/invites', label === undefined ? {} : { label }),
    listInvites: () => call('GET', '/coach/invites'),
    renewInvite: (id) => call('POST', `/coach/invites/${enc(id)}/renew`),
    cancelInvite: (id) => call('DELETE', `/coach/invites/${enc(id)}`),

    previewInvite: (code) => call('GET', `/invites/${enc(code)}`),
    acceptInvite: (code) => call('POST', `/invites/${enc(code)}/accept`, { consent: true }),
    rejectInvite: (code) => call('POST', `/invites/${enc(code)}/reject`),

    listLinks: () => call('GET', '/links'),
    cutLink: (id) => call('DELETE', `/links/${enc(id)}`),

    assign: (request) => call('POST', '/coach/assignments', request),
    listAssignments: (studentId) => call('GET', `${student(studentId)}/assignments`),
    getAssignment: (id) => call('GET', `/coach/assignments/${enc(id)}`),
    updateAssignment: (id, request) => call('PUT', `/coach/assignments/${enc(id)}`, request),
    deleteAssignment: (id) => call('DELETE', `/coach/assignments/${enc(id)}`),

    students: (since) =>
      call('GET', since === undefined ? '/coach/students' : `/coach/students?since=${enc(since)}`),
    workouts: (studentId, page = {}) => {
      const query = [
        page.cursor === undefined ? '' : `cursor=${enc(page.cursor)}`,
        page.limit === undefined ? '' : `limit=${page.limit}`,
      ].filter((q) => q !== '');
      return call(
        'GET',
        `${student(studentId)}/workouts${query.length > 0 ? `?${query.join('&')}` : ''}`,
      );
    },
    workout: (studentId, workoutId) =>
      call('GET', `${student(studentId)}/workouts/${enc(workoutId)}`),
    routines: (studentId) => call('GET', `${student(studentId)}/routines`),
    exercises: (studentId) => call('GET', `${student(studentId)}/exercises`),
    records: (studentId) => call('GET', `${student(studentId)}/records`),
    progress: (studentId, exerciseId) =>
      call('GET', `${student(studentId)}/progress?exerciseId=${enc(exerciseId)}`),

    markWorkoutSeen: (studentId, workoutStartedAt) =>
      call('POST', `${student(studentId)}/seen`, { workoutStartedAt }),

    createComment: (workoutId, text) =>
      call('POST', `/coach/workouts/${enc(workoutId)}/comments`, { text }),
    editComment: (id, text) => call('PATCH', `/coach/comments/${enc(id)}`, { text }),
    deleteComment: (id) => call('DELETE', `/coach/comments/${enc(id)}`),
  };
}
