package ticketflow;
import org.springframework.context.annotation.*;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.http.HttpStatus;

@Configuration
@EnableMethodSecurity
class Security {
    @Bean UserDetailsService users() {
        var encoder = new BCryptPasswordEncoder();
        String password = "{bcrypt}" + encoder.encode("ticketflow");
        return new InMemoryUserDetailsManager(
            User.withUsername("anna").password(password).roles("BUYER").build(),
            User.withUsername("boris").password(password).roles("BUYER").build(),
            User.withUsername("cashier").password(password).roles("CASHIER").build());
    }
    @Bean SecurityFilterChain endpoints(HttpSecurity http) throws Exception {
        return http.authorizeHttpRequests(a -> a.requestMatchers("/", "/index.html", "/ui.js", "/lab.css", "/session", "/login", "/error").permitAll()
            .anyRequest().authenticated())
            .formLogin(f -> f.successHandler((req,res,auth)->res.setStatus(204))
                .failureHandler((req,res,error)->res.setStatus(401)))
            .logout(l -> l.logoutSuccessHandler((req,res,auth)->res.setStatus(204)))
            .exceptionHandling(e -> e.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
            .build();
    }
}
