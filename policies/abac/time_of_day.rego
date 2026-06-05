package forge.abac.time_of_day

import future.keywords.in

# No production changes between midnight and 6am (configurable)
deny[msg] {
    input.environment == "production"
    input.action == "deploy"
    hour := time.clock(time.now_ns())[0]
    hour >= 0
    hour < 6
    input.claims.groups[_] != "security-team"  # Security team exempted
    msg := sprintf("Production deployments not allowed between 00:00-06:00 (current hour: %v)", [hour])
}

# No production changes on weekends
deny[msg] {
    input.environment == "production"
    input.action == "deploy"
    day := time.weekday(time.now_ns())
    day == "Saturday"
    msg := "Production deployments not allowed on Saturdays"
}

deny[msg] {
    input.environment == "production"
    input.action == "deploy"
    day := time.weekday(time.now_ns())
    day == "Sunday"
    msg := "Production deployments not allowed on Sundays"
}

# No infrastructure changes during business hours (to minimize user impact)
deny[msg] {
    input.action == "infra-change"
    hour := time.clock(time.now_ns())[0]
    hour >= 9
    hour < 17
    input.environment == "production"
    not input.claims.groups[_] == "security-team"
    msg := sprintf("Production infrastructure changes not allowed during business hours (09:00-17:00, current: %v:00)", [hour])
}

# Maintenance window enforcement: changes only during approved windows
maintenance_windows := {
    "production": [
        {"start": 1, "end": 5},    # 01:00-05:00
        {"start": 22, "end": 23},  # 22:00-23:00
    ],
    "staging": [
        {"start": 0, "end": 23},   # Any time
    ],
}

deny[msg] {
    input.action == "deploy"
    env := input.environment
    windows := maintenance_windows[env]
    hour := time.clock(time.now_ns())[0]

    # Check if current hour falls within any window
    in_window := {true | w := windows[_]; hour >= w.start; hour <= w.end}

    not in_window == {true}
    msg := sprintf("Deployments to %v are only allowed during maintenance windows: %v (current hour: %v)", [env, windows, hour])
}

# Emergency deploy override requires security-team role and justification
allow[msg] {
    input.environment == "production"
    input.claims.groups[_] == "security-team"
    input.justification
    msg := "Emergency deployment override approved by security team"
}

# Staging deployments always allowed (no time restrictions)
allow[msg] {
    input.environment == "staging"
    input.action == "deploy"
    msg := "Staging deployments allowed at any time"
}

# Dev deployments always allowed
allow[msg] {
    input.environment == "dev"
    input.action == "deploy"
    msg := "Dev deployments allowed at any time"
}
