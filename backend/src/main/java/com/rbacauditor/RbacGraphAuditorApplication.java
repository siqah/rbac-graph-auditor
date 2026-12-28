package com.rbacauditor;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

// Authentication uses stateless JWTs. Excluding the default in-memory user prevents
// Spring Security from generating and logging a default password at startup.
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
@ConfigurationPropertiesScan
public class RbacGraphAuditorApplication {

    public static void main(String[] args) {
        SpringApplication.run(RbacGraphAuditorApplication.class, args);
    }
}
