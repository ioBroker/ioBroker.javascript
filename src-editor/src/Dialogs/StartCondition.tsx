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
    MenuItem,
    Select,
} from '@mui/material';
import { Check as IconOk, Close as IconCancel, HourglassEmpty as IconWait } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import ReadyConditions, {
    isDuration,
    isValid,
    renderField,
    toCondition,
    toRow,
    type ConditionContext,
    type ConditionRow,
} from '../Components/ReadyConditions';
import { DEFAULT_TIMEOUT_MS, parseNumber, type StartCondition } from '../startCondition';

interface DialogStartConditionProps extends ConditionContext {
    startCondition: StartCondition | null;
    /** The new start condition, null if the script starts at once. Saving stays the user's decision */
    onChange: (startCondition: StartCondition | null) => void;
    onClose: () => void;
}

/** Edits what must be available before the first line of a script runs */
const DialogStartCondition: React.FC<DialogStartConditionProps> = ({
    startCondition,
    onChange,
    onClose,
    ...context
}) => {
    const [rows, setRows] = useState<ConditionRow[]>(() => (startCondition?.all || []).map(toRow));
    const [stable, setStable] = useState(() => (startCondition ? String((startCondition.stableMs || 0) / 1000) : '2'));
    const [timeout, setTimeoutText] = useState(() => String((startCondition?.timeoutMs || DEFAULT_TIMEOUT_MS) / 1000));
    const [onTimeout, setOnTimeout] = useState<'wait' | 'fail'>(startCondition?.onTimeout || 'wait');

    // Without conditions, the times are not shown and not saved
    const valid = !rows.length || (rows.every(isValid) && isDuration(stable) && (parseNumber(timeout) ?? 0) > 0);

    const result: StartCondition | null = rows.length
        ? {
              all: rows.map(toCondition),
              stableMs: Math.round((parseNumber(stable) || 0) * 1000),
              timeoutMs: Math.round((parseNumber(timeout) || 0) * 1000),
              onTimeout,
          }
        : null;
    // Compared with what the dialog showed first and not with the saved condition, which may leave out defaults
    const [initial] = useState(() => JSON.stringify(result));
    const changed = JSON.stringify(result) !== initial;

    const apply = (): void => {
        onChange(result);
        onClose();
    };

    return (
        <Dialog
            open
            maxWidth="sm"
            fullWidth
            onClose={onClose}
        >
            <DialogTitle style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <IconWait />
                {I18n.t('Start condition')}
            </DialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Alert severity="info">{I18n.t('startCondition_help')}</Alert>
                <ReadyConditions
                    rows={rows}
                    onRows={setRows}
                    {...context}
                />
                {rows.length ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '8px 16px' }}>
                        {renderField(I18n.t('startCondition_stable'), stable, setStable, !isDuration(stable), 200)}
                        {renderField(
                            I18n.t('startCondition_timeout'),
                            timeout,
                            setTimeoutText,
                            !((parseNumber(timeout) ?? 0) > 0),
                            200,
                        )}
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
                                <MenuItem value="wait">{I18n.t('startCondition_onTimeout_wait')}</MenuItem>
                                <MenuItem value="fail">{I18n.t('startCondition_onTimeout_fail')}</MenuItem>
                            </Select>
                        </FormControl>
                    </div>
                ) : null}
            </DialogContent>
            <DialogActions>
                <Button
                    variant="contained"
                    color="primary"
                    disabled={!valid || !changed}
                    startIcon={<IconOk />}
                    onClick={apply}
                >
                    {I18n.t('Apply')}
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

export default DialogStartCondition;
