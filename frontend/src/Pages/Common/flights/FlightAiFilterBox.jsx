import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { AI_FAILURE_COPY, isEmptyReply, readAiFilters } from './aiFilters';

const MAX_LENGTH = 300;
const CHANGE_DATE_NOTE = 'To change the date, change the search above.';

const dateLabel = (iso) => {
  const date = new Date(`${iso}T12:00:00Z`);
  const part = (options) => date.toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
  return `${part({ weekday: 'short' })}, ${part({ day: 'numeric' })} ${part({ month: 'short' })}`;
};

function FlightAiFilterBox({ context, onApply, onSearchDate }) {
  const [text, setText] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [notes, setNotes] = useState([]);
  const [newDate, setNewDate] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    const sentence = text.trim();
    if (!sentence || isBusy) return;
    setIsBusy(true);
    setMessage(null);
    setNotes([]);
    setNewDate(null);
    try {
      const reply = await readAiFilters(sentence, context);
      if (isEmptyReply(reply)) {
        setMessage(AI_FAILURE_COPY);
        return;
      }
      onApply(reply);
      const askedDate = reply.newSearch?.departDate || null;
      const canSearch = Boolean(askedDate && onSearchDate);
      setNotes(askedDate && !canSearch ? [...(reply.notes || []), CHANGE_DATE_NOTE] : (reply.notes || []));
      setNewDate(canSearch ? askedDate : null);
    } catch (error) {
      setMessage(error?.message || AI_FAILURE_COPY);
    } finally {
      setIsBusy(false);
    }
  };

  const hasFeedback = Boolean(message) || notes.length > 0 || Boolean(newDate);

  return (
    <div className="mb-3 rounded-xl border border-[#B9D0DC] bg-white p-1.5 shadow-sm transition-colors focus-within:border-[#0890BC]">
      <form onSubmit={submit} className="flex items-center gap-2">
        <Sparkles className="ml-1.5 h-4 w-4 shrink-0 text-[#0890BC]" aria-hidden="true" />
        <input
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={MAX_LENGTH}
          aria-label="Describe the flight you want"
          placeholder={'Try "nonstop, after 6 pm, under $600"'}
          className="min-w-0 flex-1 border-0 bg-transparent px-0 py-1.5 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-0"
        />
        <button
          type="submit"
          disabled={!text.trim() || isBusy}
          aria-busy={isBusy}
          className="shrink-0 rounded-lg bg-[#055B75] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#034457] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBusy ? 'Reading…' : 'Apply'}
        </button>
      </form>
      <div aria-live="polite" className={hasFeedback ? 'mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 px-2 pb-1 text-xs' : 'sr-only'}>
        {message && <p className="text-gray-600">{message}</p>}
        {notes.map((note) => (
          <p key={note} className="text-[#034457]">{note}</p>
        ))}
        {newDate && (
          <button
            type="button"
            onClick={() => onSearchDate(newDate)}
            className="font-semibold text-[#0890BC] hover:text-[#055B75] hover:underline"
          >
            Search again for {dateLabel(newDate)}
          </button>
        )}
      </div>
    </div>
  );
}

export default React.memo(FlightAiFilterBox);
