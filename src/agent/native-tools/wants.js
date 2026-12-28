// When the direct tools for calendar, documents and dates are offered: only a request that speaks of them pays for their schema.
const said = (re) => (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && re.test(m.content));

export const wantsCalendar = said(/calendar|\bevents?\b|meeting|appointment|schedule|diary|busy|\bfree\b|日历|日曆|会议|會議|日程/i);
export const wantsDocument = said(/document|\bdoc\b|letter|report|table|write[- ]?up|summary|summar|文档|文件|表格|信/i);
export const wantsDates = said(/clash|overlap|conflict|same (day|time|dates?)|double[- ]?book|\bdates?\b|trip|schedule|calendar|冲突|衝突|重叠|日期/i);
export const wantsMath = said(/total|altogether|add (them )?up|sum|how much|average|cost|owe|price|spen[dt]|budget|percent|%|invoice|总|合计|共|多少钱/i);
export const wantsTable = said(/\bexcel\b|\.xlsx|\.csv|\b(?:list|table|spreadsheet|receipts|addresses)\b|表格|tabelle|tableau/i);
export const wantsPlan = said(/time ?table|\brotas?\b|\broster|seating|(?:duty|shift|watering|cleaning|tournament|match|training) (?:plan|schedule)|stundenplan|dienstplan|sitzplan/i);
export const wantsSlides = said(/presentation|slides?\b|slideshow|power ?point|keynote|pitch deck|exposé|diaporama|演示|幻灯/i);
