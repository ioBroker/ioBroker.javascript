import React, { Suspense, useEffect, useState } from 'react';
import { Button, IconButton } from '@mui/material';
import { Snooze as IconPause } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import { parseScripts } from '../startCondition';
import { describePause, pauseTitle, type PauseOptions, type ScriptPause } from '../scriptPause';
import type { ConditionContext } from './ReadyConditions';

const DialogPauseScript = React.lazy(() => import('../Dialogs/PauseScript'));

/** How long the instance may take to answer: it waits for the `onStop()` of the script */
const ANSWER_TIMEOUT = 30_000;

interface ScriptPauseControlProps extends ConditionContext {
    /** ID of the script */
    id: string;
    /** Instance of the script, e.g. `javascript.0` */
    instance: string;
    buttonStyle?: React.CSSProperties;
    textStyle?: React.CSSProperties;
}

const translate = (text: string, ...args: (string | number)[]): string => I18n.t(text, ...args);

/** The button that pauses a script for a while. While it is paused: the rest of the time and "Resume now" */
const ScriptPauseControl: React.FC<ScriptPauseControlProps> = ({
    id,
    instance,
    buttonStyle,
    textStyle,
    ...context
}) => {
    const { socket } = context;
    const [pauses, setPauses] = useState<Record<string, ScriptPause>>({});
    const [open, setOpen] = useState(false);
    const [error, setError] = useState('');
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const stateId = `${instance}.info.pausedScripts`;
        const onState = (_id: string, state: ioBroker.State | null | undefined): void => {
            setNow(Date.now());
            setPauses(parseScripts<ScriptPause>(state?.val));
        };
        socket
            .subscribeState(stateId, onState)
            .catch((e: unknown) => console.warn(`Cannot read ${stateId}: ${String(e)}`));
        return () => socket.unsubscribeState(stateId, onState);
    }, [socket, instance]);

    // another script was selected
    useEffect(() => {
        setOpen(false);
        setError('');
    }, [id]);

    const pause = pauses[id] || null;
    const counting = !!pause?.endsAt;
    useEffect(() => {
        if (!counting) {
            return undefined;
        }
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [counting]);

    const send = async (command: 'pauseScript' | 'resumeScript', options?: PauseOptions): Promise<string | null> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const noAnswer = new Promise<{ error: string }>(resolve => {
            timer = setTimeout(() => resolve({ error: I18n.t('pauseScript_noAnswer', instance) }), ANSWER_TIMEOUT);
        });
        const answer = (await Promise.race([socket.sendTo(instance, command, { script: id, options }), noAnswer])) as
            { error?: string; result?: { alreadyMet?: boolean } } | undefined;
        clearTimeout(timer);
        return answer?.error || (answer?.result?.alreadyMet ? I18n.t('pauseScript_alreadyMet') : null);
    };

    const resume = (): Promise<string | null> => send('resumeScript');

    return (
        <>
            <IconButton
                title={I18n.t('pauseScript_title')}
                style={buttonStyle}
                color={pause ? 'primary' : 'default'}
                size="medium"
                onClick={() => setOpen(true)}
            >
                <IconPause />
            </IconButton>
            {pause ? (
                <>
                    <span
                        style={textStyle}
                        title={error || describePause(pause, now, translate)}
                    >
                        {error || pauseTitle(pause, now, translate)}
                    </span>
                    <Button
                        color="grey"
                        variant="contained"
                        size="small"
                        style={{ marginLeft: 8 }}
                        onClick={() =>
                            void resume()
                                .catch((e: unknown) => String(e))
                                .then(text => setError(text || ''))
                        }
                    >
                        {I18n.t('pauseScript_resume')}
                    </Button>
                </>
            ) : null}
            {open ? (
                <Suspense fallback={null}>
                    <DialogPauseScript
                        {...context}
                        pause={pause}
                        onPause={options => send('pauseScript', options)}
                        onResume={resume}
                        onClose={() => setOpen(false)}
                    />
                </Suspense>
            ) : null}
        </>
    );
};

export default ScriptPauseControl;
