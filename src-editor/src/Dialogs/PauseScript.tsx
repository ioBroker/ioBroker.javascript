import React, { useState } from 'react';
import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControl,
    InputLabel,
    LinearProgress,
    MenuItem,
    Select,
    TextField,
} from '@mui/material';
import { Close as IconCancel, PlayArrow as IconResume, Snooze as IconPause } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import ReadyConditions, {
    isDuration,
    isValid,
    renderField,
    toCondition,
    type ConditionContext,
    type ConditionRow,
} from '../Components/ReadyConditions';
import { parseNumber } from '../startCondition';
import { describePause, type PauseOptions, type ScriptPause } from '../scriptPause';

interface DialogPauseScriptProps extends ConditionContext {
    /** The pause the script has now */
    pause: ScriptPause | null;
    /** Sends the command; returns a text if there is something to tell, e.g. an error, and null if all is done */
    onPause: (options: PauseOptions) => Promise<string | null>;
    onResume: () => Promise<string | null>;
    onClose: () => void;
}

const minutes = (text: string): number => Math.round((parseNumber(text) || 0) * 60_000);

/** Pauses a script for a time or until a condition is met, or ends the pause */
const DialogPauseScript: React.FC<DialogPauseScriptProps> = ({ pause, onPause, onResume, onClose, ...context }) => {
    const [duration, setDuration] = useState(pause ? '' : '45');
    const [rows, setRows] = useState<ConditionRow[]>([]);
    const [stable, setStable] = useState('2');
    const [timeout, setTimeoutText] = useState('');
    const [onTimeout, setOnTimeout] = useState<'stayPaused' | 'resume'>('stayPaused');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [answer, setAnswer] = useState<string | null>(null);

    const durationMs = minutes(duration);
    const timeoutMs = minutes(timeout);
    const valid =
        (durationMs > 0 || rows.length > 0) &&
        isDuration(duration) &&
        rows.every(isValid) &&
        isDuration(stable) &&
        isDuration(timeout);

    const send = (command: Promise<string | null>): void => {
        setBusy(true);
        setAnswer(null);
        void command
            .catch((e: unknown) => String(e))
            .then(text => {
                setBusy(false);
                if (text) {
                    setAnswer(text);
                } else {
                    onClose();
                }
            });
    };

    const apply = (): void =>
        send(
            onPause({
                ...(durationMs ? { durationMs } : undefined),
                ...(rows.length
                    ? {
                          until: rows.map(toCondition),
                          stableMs: Math.round((parseNumber(stable) || 0) * 1000),
                          ...(timeoutMs ? { timeoutMs, onTimeout } : undefined),
                      }
                    : undefined),
                ...(reason.trim() ? { reason: reason.trim() } : undefined),
            }),
        );

    return (
        <Dialog
            open
            maxWidth="sm"
            fullWidth
            onClose={onClose}
        >
            <DialogTitle style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <IconPause />
                {I18n.t('pauseScript_title')}
            </DialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {pause ? (
                    <Alert
                        severity="warning"
                        style={{ whiteSpace: 'pre-line' }}
                        action={
                            <Button
                                color="inherit"
                                size="small"
                                disabled={busy}
                                startIcon={<IconResume />}
                                onClick={() => send(onResume())}
                            >
                                {I18n.t('pauseScript_resume')}
                            </Button>
                        }
                    >
                        {describePause(pause, Date.now(), (text, ...args) => I18n.t(text, ...args))}
                    </Alert>
                ) : null}
                <Alert severity="info">{I18n.t('pauseScript_help')}</Alert>
                {renderField(I18n.t('pauseScript_duration'), duration, setDuration, !isDuration(duration), 200)}
                <div>{I18n.t('pauseScript_until')}</div>
                <ReadyConditions
                    rows={rows}
                    onRows={setRows}
                    {...context}
                />
                {rows.length ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '8px 16px' }}>
                        {renderField(I18n.t('startCondition_stable'), stable, setStable, !isDuration(stable), 220)}
                        {renderField(I18n.t('pauseScript_timeout'), timeout, setTimeoutText, !isDuration(timeout), 220)}
                        {timeoutMs ? (
                            <FormControl
                                variant="standard"
                                style={{ minWidth: 260 }}
                            >
                                <InputLabel>{I18n.t('startCondition_onTimeout')}</InputLabel>
                                <Select
                                    variant="standard"
                                    value={onTimeout}
                                    onChange={e => setOnTimeout(e.target.value)}
                                >
                                    <MenuItem value="stayPaused">{I18n.t('pauseScript_onTimeout_stayPaused')}</MenuItem>
                                    <MenuItem value="resume">{I18n.t('pauseScript_onTimeout_resume')}</MenuItem>
                                </Select>
                            </FormControl>
                        ) : null}
                    </div>
                ) : null}
                {rows.length && durationMs ? <div>{I18n.t('pauseScript_both')}</div> : null}
                <TextField
                    variant="standard"
                    fullWidth
                    label={I18n.t('pauseScript_reason')}
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                />
                {busy ? <LinearProgress /> : null}
                {answer ? <Alert severity="warning">{answer}</Alert> : null}
            </DialogContent>
            <DialogActions>
                <Button
                    variant="contained"
                    color="primary"
                    disabled={!valid || busy}
                    startIcon={<IconPause />}
                    onClick={apply}
                >
                    {I18n.t('pauseScript_pause')}
                </Button>
                <Button
                    variant="contained"
                    color="grey"
                    startIcon={<IconCancel />}
                    onClick={onClose}
                >
                    {I18n.t('Cancel')}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default DialogPauseScript;
