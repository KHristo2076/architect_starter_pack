package ticketflow;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

/** The final exercise deliberately registers two equal candidates in this profile. */
@Configuration
@Profile("diagnosis")
class DiagnosisConfig {
    record PricePolicy(String name) {}
    record FestivalDesk(PricePolicy policy) {}

    @Bean PricePolicy standardPrice() { return new PricePolicy("standard"); }
    @Bean PricePolicy festivalPrice() { return new PricePolicy("festival"); }

    @Bean FestivalDesk festivalDesk(PricePolicy policy) { return new FestivalDesk(policy); }
}
