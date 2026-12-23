import { MANAGER_GUIDE } from '../../../api/src/domain/managerGuide';

/** The guide for an AI that runs an owner's teams, as plain text. The API serves the same one. */
export const GET = () => new Response(MANAGER_GUIDE, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
