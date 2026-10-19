"""GitHub integration service: fetch commits from GitHub REST API."""
import json
import logging
from datetime import datetime, timedelta
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from sqlalchemy.orm import Session

from .. import models

logger = logging.getLogger(__name__)

GITHUB_API_BASE = "https://api.github.com"
COMMITS_PER_PAGE = 30
SYNC_COOLDOWN_MINUTES = 60


def _github_get(path: str, token: str) -> list | dict:
    """Make an authenticated GET request to the GitHub API."""
    url = f"{GITHUB_API_BASE}{path}"
    req = Request(url)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    req.add_header("User-Agent", "ProjectBrain/1.0")
    try:
        with urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode())
    except HTTPError as e:
        body = e.read().decode() if e.fp else ""
        logger.warning("GitHub API error %s %s: %s", e.code, url, body[:200])
        raise


def validate_connection(repo_owner: str, repo_name: str, token: str) -> bool:
    """Test that the token can access the repo. Returns True on success."""
    try:
        _github_get(f"/repos/{repo_owner}/{repo_name}", token)
        return True
    except Exception:
        return False


def fetch_commits(repo_owner: str, repo_name: str, token: str, since: datetime | None = None) -> list[dict]:
    """Fetch recent commits from GitHub. Returns list of commit dicts."""
    path = f"/repos/{repo_owner}/{repo_name}/commits?per_page={COMMITS_PER_PAGE}"
    if since:
        path += f"&since={since.isoformat()}Z"
    try:
        data = _github_get(path, token)
        commits = []
        for item in data:
            commit_data = item.get("commit", {})
            author = commit_data.get("author", {})
            commits.append({
                "sha": item["sha"],
                "message": commit_data.get("message", ""),
                "author_name": author.get("name"),
                "author_email": author.get("email"),
                "committed_at": author.get("date"),
                "url": item.get("html_url", ""),
            })
        return commits
    except Exception as e:
        logger.warning("Failed to fetch commits for %s/%s: %s", repo_owner, repo_name, e)
        return []


def sync_commits(project_id: int, db: Session, force: bool = False) -> dict:
    """Sync commits from GitHub for a project. Returns sync result stats."""
    connection = (
        db.query(models.GitHubConnection)
        .filter(models.GitHubConnection.project_id == project_id)
        .first()
    )
    if not connection:
        return {"new_commits": 0, "total_commits": 0, "last_synced_at": None}

    # Check cooldown (skip if synced recently, unless forced)
    if not force and connection.last_synced_at:
        cooldown = datetime.utcnow() - timedelta(minutes=SYNC_COOLDOWN_MINUTES)
        if connection.last_synced_at > cooldown:
            total = db.query(models.GitHubCommit).filter(
                models.GitHubCommit.project_id == project_id
            ).count()
            return {
                "new_commits": 0,
                "total_commits": total,
                "last_synced_at": connection.last_synced_at,
            }

    # Fetch commits since last sync (or all recent if first sync)
    raw_commits = fetch_commits(
        connection.repo_owner,
        connection.repo_name,
        connection.access_token,
        since=connection.last_synced_at,
    )

    # Deduplicate by SHA
    existing_shas = set(
        row[0] for row in
        db.query(models.GitHubCommit.sha)
        .filter(models.GitHubCommit.project_id == project_id)
        .all()
    )

    new_count = 0
    for c in raw_commits:
        if c["sha"] in existing_shas:
            continue
        committed_at_str = c["committed_at"] or ""
        try:
            committed_at = datetime.fromisoformat(committed_at_str.replace("Z", "+00:00"))
        except (ValueError, AttributeError):
            committed_at = datetime.utcnow()
        commit = models.GitHubCommit(
            project_id=project_id,
            sha=c["sha"],
            message=c["message"],
            author_name=c["author_name"],
            author_email=c["author_email"],
            committed_at=committed_at,
            url=c["url"],
        )
        db.add(commit)
        new_count += 1

    connection.last_synced_at = datetime.utcnow()
    db.commit()

    total = db.query(models.GitHubCommit).filter(
        models.GitHubCommit.project_id == project_id
    ).count()

    return {
        "new_commits": new_count,
        "total_commits": total,
        "last_synced_at": connection.last_synced_at,
    }


def get_recent_commits_for_context(project_id: int, db: Session, limit: int = 20) -> str:
    """Build a text section of recent commits for AI context injection."""
    commits = (
        db.query(models.GitHubCommit)
        .filter(models.GitHubCommit.project_id == project_id)
        .order_by(models.GitHubCommit.committed_at.desc())
        .limit(limit)
        .all()
    )
    if not commits:
        return ""

    connection = (
        db.query(models.GitHubConnection)
        .filter(models.GitHubConnection.project_id == project_id)
        .first()
    )
    repo_label = f"{connection.repo_owner}/{connection.repo_name}" if connection else "GitHub"

    lines = [f"\n=== Recent Git Commits ({repo_label}) ==="]
    for c in commits:
        date_str = c.committed_at.strftime("%Y-%m-%d %H:%M")
        msg_first_line = c.message.split("\n")[0][:120]
        author = c.author_name or c.author_email or "unknown"
        lines.append(f"- [{date_str}] {author}: {msg_first_line}")

    return "\n".join(lines)
