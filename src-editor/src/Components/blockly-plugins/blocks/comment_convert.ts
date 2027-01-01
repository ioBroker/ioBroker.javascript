import { Events, serialization, type Block, type Connection } from 'blockly/core';

/** Only replace a normal, editable statement comment in the workspace. */
export function canConvertComment(block: Block): boolean {
    return (
        block.type === 'comment' &&
        !block.isDisposed() &&
        !block.isShadow() &&
        !block.isInsertionMarker() &&
        !block.isInFlyout &&
        block.isEditable() &&
        block.isDeletable() &&
        !!block.previousConnection &&
        !!block.nextConnection
    );
}

/** Replace one comment, keeping the surrounding statement chain outside the new empty wrapper. */
export function convertComment(block: Block): Block | null {
    if (!canConvertComment(block)) {
        return null;
    }
    const state = serialization.blocks.save(block, {
        addCoordinates: true,
        addInputBlocks: false,
        addNextBlocks: false,
        saveIds: false,
    });
    if (!state) {
        return null;
    }
    const previous = block.previousConnection!;
    const next = block.nextConnection!;
    const before = previous.targetConnection;
    const after = next.targetConnection;
    const checker = block.workspace.connectionChecker;
    const compatible = (a: Connection | null, b: Connection | null): boolean =>
        !b || (!!a && checker.doTypeChecks(a, b));
    const previousGroup = Events.getGroup();
    if (!previousGroup) {
        Events.setGroup(true);
    }
    let replacement: Block | undefined;
    try {
        replacement = serialization.blocks.append({ ...state, type: 'comment_statement' }, block.workspace, {
            recordUndo: true,
        });
        const newPrevious = replacement.previousConnection;
        const newNext = replacement.nextConnection;
        // Preflight before disconnecting anything. The new STACK input remains empty.
        if (!newPrevious || !newNext || !compatible(newPrevious, before) || !compatible(newNext, after)) {
            replacement.dispose(false);
            return null;
        }
        if (after) {
            next.disconnect();
        }
        if (before) {
            previous.disconnect();
        }
        if (before && !newPrevious.connect(before)) {
            throw new Error('Cannot reconnect the preceding statement');
        }
        if (after && !newNext.connect(after)) {
            throw new Error('Cannot reconnect the following statement');
        }
        block.dispose(false);
        return replacement;
    } catch (error) {
        // Keep the original chain intact if a workspace-specific connection checker rejects a move.
        if (replacement && !replacement.isDisposed()) {
            if (replacement.previousConnection?.isConnected()) {
                replacement.previousConnection.disconnect();
            }
            if (replacement.nextConnection?.isConnected()) {
                replacement.nextConnection.disconnect();
            }
            replacement.dispose(false);
        }
        if (!block.isDisposed()) {
            if (before && !previous.isConnected()) {
                previous.connect(before);
            }
            if (after && !next.isConnected()) {
                next.connect(after);
            }
        }
        console.warn('Could not convert comment to statement comment', error);
        return null;
    } finally {
        if (!previousGroup) {
            Events.setGroup(false);
        }
    }
}
