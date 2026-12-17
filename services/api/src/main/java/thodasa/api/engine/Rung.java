package thodasa.api.engine;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
public class Rung {
    public String id;
    public String label;
    public double value;
    public String unit;
    /** true when the Keeper added this choice; null (absent) for generated ones, matching the schema's const. */
    public Boolean custom;

    public Rung() {}

    public Rung(String id, String label, double value, String unit, Boolean custom) {
        this.id = id; this.label = label; this.value = value; this.unit = unit; this.custom = custom;
    }
}
