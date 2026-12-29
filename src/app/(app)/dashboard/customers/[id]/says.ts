// The messages this page can show, by code: the words, and if it is good news. The actions use them too.
export const FLASH: Record<string, [string, boolean]> = {
  partial: ["The customer was added, but some details didn't save. Check the page and add what's missing.", false],
  saved: ["Saved.", true], noted: ["Note added.", true], fu_added: ["Follow-up added.", true], fu_done: ["Follow-up completed.", true],
  fu_reopened: ["Follow-up reopened.", true], pkgused: ["Marked as used.", true], pkgback: ["Put back.", true], pkgfail: ["That change was not allowed.", false], file_added: ["Document uploaded.", true], file_removed: ["Document removed.", true],
  name: ["Please enter a name.", false], phone: ["That phone number doesn't look right.", false], email: ["That email doesn't look right.", false],
  note_len: ["A note needs 1 to 2000 characters.", false], fu_title: ["Describe the follow-up in 1 to 200 characters.", false],
  fu_date: ["Pick a due date.", false], file_none: ["Choose a file first.", false], file_type: ["Only PDF, PNG or JPG files are allowed.", false],
  file_big: ["That file is over 10 MB.", false], owner_team: ["The account owner must be on your team.", false],
  del_name: ["The name you typed didn't match, so nothing was deleted.", false],
  del_upcoming: ["They still have upcoming bookings. Cancel those first.", false],
  denied: ["You aren't allowed to do that for this customer.", false], failed: ["Something went wrong. Try again.", false],
};
