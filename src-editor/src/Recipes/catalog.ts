import type { AdminConnection } from '@iobroker/gui-components';

import { recipeKind } from './logic';
import type { RecipeCatalogAnswer } from './types';

let loading: Promise<RecipeCatalogAnswer> | null = null;

/**
 * The catalog of the recipes, from the adapter (message "getRecipes"). Asked once per session: the
 * adapter keeps it for an hour anyway. `force` loads it again from the internet.
 *
 * @param socket connection
 * @param instanceId the javascript instance, like system.adapter.javascript.0
 * @param force load it again
 */
export function loadCatalog(
    socket: AdminConnection,
    instanceId: string,
    force?: boolean,
): Promise<RecipeCatalogAnswer> {
    if (!loading || force) {
        loading = socket
            .sendTo(instanceId.replace(/^system\.adapter\./, ''), 'getRecipes', { force: !!force })
            .then((answer: RecipeCatalogAnswer | null) => {
                if (!answer) {
                    return { recipes: [], error: 'no answer' };
                }
                // a kind of script this editor does not know yet is left out, as minJavascript would do it
                return { ...answer, recipes: (answer.recipes || []).filter(recipe => recipeKind(recipe)) };
            })
            .catch((error: unknown): RecipeCatalogAnswer => {
                // the next try asks again
                loading = null;
                return { recipes: [], error: String(error) };
            });
    }
    return loading;
}
