export const parseCalendarDate = (iso: string) => new Date(`${iso}T00:00:00`);

export const calendarDateKey = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
