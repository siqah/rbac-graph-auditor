package com.rbacauditor.graph;

public enum Sensitivity {
    LOW,
    MEDIUM,
    HIGH,
    CRITICAL;

    public boolean isSensitive() {
        return this == HIGH || this == CRITICAL;
    }
}
