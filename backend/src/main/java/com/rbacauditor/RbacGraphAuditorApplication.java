package com.rbacauditor;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class RbacGraphAuditorApplication {

    public static void main(String[] args) {
        SpringApplication.run(RbacGraphAuditorApplication.class, args);
    }
}
