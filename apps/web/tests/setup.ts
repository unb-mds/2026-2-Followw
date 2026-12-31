import { installApiClient } from '#/queries/client.ts';

import { mockBrowserLayoutEffect } from './helpers/base-ui.ts';

installApiClient();
// vale para a suíte toda: a ordem dos arquivos varia entre máquinas e decidiria o hook do Base UI
await mockBrowserLayoutEffect();
