# Vilsun ERP – branded feedback and loading

Updates included:
- A Vilsun-logo loading overlay with animated red/orange spinner during workspace startup.
- A branded dashboard loading overlay while dashboard data is being fetched.
- A login-in-progress indicator and disabled sign-in button while credentials are checked.
- A success dialog with an animated green tick and an “OK, understood” acknowledgement after successful API create/update/delete actions (including Add person).
- API failures continue to show the existing error messages and do not show a success dialog.

The success dialog is intentionally triggered only after a successful server response, not merely when a button is clicked.
