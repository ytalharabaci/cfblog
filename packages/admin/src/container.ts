import { createAdminApi } from './api/admin-api.ts';
import { ApiClient } from './api/client.ts';
import { DeployClient } from './publish/deploy-client.ts';

const client = new ApiClient();

/** Panelin bağımlılıkları burada bir kez kurulur. */
export const container = {
  api: createAdminApi(client),
  deploy: new DeployClient(client),
};
