class AgentRunError(Exception):
    """Raise from a runner to end the run with a RUN_ERROR the user may see.

    Any other exception also ends the run, but with a generic message, so internal details
    (stack traces, provider errors, keys in URLs) never reach the client.
    """

    def __init__(self, message: str, code: str = "agent_error") -> None:
        super().__init__(message)
        self.message = message
        self.code = code
